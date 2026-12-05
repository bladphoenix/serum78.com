# Spesifikasi: Organisme Pengganggu Tanaman (OPT)

Fitur ensiklopedia **hama, penyakit, dan gulma** untuk semua tanaman di situs (61 komoditas di
`src/data/komoditas/` + 15 jenis pohon di `src/data/pohon/`). Istilah resmi dalam UU No. 22 Tahun 2019
tentang Sistem Budi Daya Pertanian Berkelanjutan adalah *Organisme Pengganggu Tumbuhan*; situs memakai
"Organisme Pengganggu Tanaman (OPT)" dan menyebut istilah resminya di halaman pengantar.

Pemilik berkas:
- **Data** `src/data/opt/*.json`, artikel `src/content/opt/*.html`, glosarium `src/data/glosarium/opt.json` → tim konten.
- **Kode** `build/lib/opt.mjs`, `build/test/opt.test.mjs`, `build/test/fixtures/opt/`, blok CSS `/* === OPT === */` di akhir `src/assets/css/app.css` → tim build.
- Kalkulator intensitas serangan → tim kalkulator (lihat §9).

---

## 1. Berkas data — satu OPT per berkas

`src/data/opt/<slug>.json`, `slug` = nama berkas (huruf kecil, angka, tanda hubung). Satu berkas = satu
organisme (spesies, atau kompleks spesies bila pustaka Indonesia memang membahasnya bersama, mis.
"kutu daun"). OPT yang menyerang banyak tanaman **tetap satu berkas** dengan banyak `tanaman_inang`.

```json
{
  "slug": "wereng-batang-cokelat",
  "nama": "Wereng batang cokelat",
  "nama_lain": ["WBC", "brown planthopper"],
  "nama_ilmiah": "Nilaparvata lugens",
  "penulis_takson": "(Stål, 1854)",
  "kategori": "hama",
  "golongan": "serangga",
  "taksonomi": "Hemiptera: Delphacidae",
  "tanaman_inang": ["padi-sawah", "padi-gogo"],
  "inang_lain": "Hanya padi dan kerabat liarnya (Oryza spp.); Leersia hexandra sebagai inang alternatif.",
  "bagian_diserang": ["pangkal batang", "pelepah daun"],
  "fase_rentan": "Anakan sampai bunting; populasi naik cepat 2–3 generasi setelah tanam.",
  "ringkas": "Menghisap cairan pangkal batang hingga tanaman kering (hopperburn) dan menularkan virus kerdil rumput serta kerdil hampa.",
  "gejala": ["Daun menguning dari bawah lalu mengering seperti terbakar (hopperburn), biasanya berupa bercak melingkar di petak.", "..."],
  "tanda": "Nimfa dan imago cokelat bergerombol di pangkal rumpun dekat permukaan air.",
  "bioekologi": "Siklus hidup 23–32 hari; imago bersayap pendek (brakhiptera) bertelur banyak ...",
  "faktor_pemicu": ["Pemupukan N berlebih", "Tanam tidak serempak", "Insektisida yang memicu resurjensi"],
  "ambang": { "teks": "Ambang ekonomi: 5 ekor per rumpun pada tanaman berumur < 40 HST ...", "sumber": "Ditjen Tanaman Pangan (2018)" },
  "pengendalian": {
    "pencegahan": ["Tanam serempak dalam satu hamparan", "Varietas tahan wereng (mis. Inpari 33)", "..."],
    "hayati": ["Lestarikan musuh alami: laba-laba _Lycosa pseudoannulata_, kepik _Cyrtorhinus lividipennis_", "Jamur _Metarhizium anisopliae_"],
    "mekanis_fisik": ["Lampu perangkap untuk memantau imago migran"],
    "kimia": {
      "catatan": "Hanya bila populasi melampaui ambang. Pakai insektisida terdaftar untuk sasaran ini, ikuti dosis label, dan rotasi kelompok cara kerja (IRAC).",
      "bahan_aktif": ["pimetrozin", "dinotefuran"]
    }
  },
  "vektor": null,
  "musuh_alami": ["_Lycosa pseudoannulata_ (laba-laba serigala)", "_Cyrtorhinus lividipennis_"],
  "status": ["OPT utama padi"],
  "sebaran": "Seluruh sentra padi Indonesia; ledakan besar 1976–1979, 1986, 2010–2011.",
  "terkait": ["kerdil-rumput-padi", "kerdil-hampa-padi"],
  "halaman_terkait": ["/pangan/hama-penyakit-padi/"],
  "catatan": "",
  "sumber": [
    { "judul": "Pedoman Pengamatan dan Pelaporan Perlindungan Tanaman Pangan", "penerbit": "Direktorat Perlindungan Tanaman Pangan", "tahun": 2018, "url": "https://..." }
  ],
  "diperbarui": "2026-11-19"
}
```

### Kolom

| Kolom | Wajib | Isi |
|---|---|---|
| `slug` | ya | sama dengan nama berkas |
| `nama` | ya | nama Indonesia yang paling umum (huruf kapital hanya di awal) |
| `nama_lain` | – | array: nama daerah, singkatan, nama Inggris |
| `nama_ilmiah` | ya | nama sah terkini (cek EPPO Global Database/GBIF/CABI). Tanpa penulis. Untuk kompleks: "_Meloidogyne_ spp." boleh ditulis `Meloidogyne spp.` |
| `penulis_takson` | – | mis. "(Stål, 1854)" |
| `kategori` | ya | `hama` \| `penyakit` \| `gulma` |
| `golongan` | ya | hama: `serangga`, `tungau`, `moluska`, `tikus`, `burung`, `mamalia-lain`, `lainnya`; penyakit: `jamur`, `oomisetes`, `bakteri`, `virus`, `fitoplasma`, `nematoda`, `alga`, `tumbuhan-parasit`, `lainnya`; gulma: `rumput`, `teki`, `daun-lebar`, `pakis`, `gulma-air`, `parasit` |
| `taksonomi` | ya | hama: "Ordo: Famili"; penyakit: "Kelompok: Famili/Genus" (mis. "Ascomycota: Pyriculariaceae", "Begomovirus (Geminiviridae)"); gulma: "Famili" |
| `tanaman_inang` | ya | ≥1 slug dari `src/data/komoditas/` **atau** `src/data/pohon/`. Hanya tanaman yang memang diserang secara berarti di Indonesia |
| `inang_lain` | – | teks: inang di luar daftar situs (gulma inang, tanaman lain) |
| `bagian_diserang` | ya* | array (akar, umbi, batang, daun, bunga, buah, biji, polong, tongkol, malai, pucuk, …). *Gulma: kosongkan atau pakai `["seluruh tanaman (persaingan)"]` |
| `fase_rentan` | – | fase tanaman paling rentan |
| `ringkas` | ya | 1–2 kalimat (≤ 220 karakter) untuk kartu/tabel |
| `gejala` | ya (hama/penyakit) | array poin gejala pada tanaman |
| `ciri` | ya (gulma) | array ciri pengenal gulma (morfologi, habitat, cara berkembang biak) |
| `dampak` | – (gulma dianjurkan) | teks: kehilangan hasil, alelopati, inang OPT lain |
| `tanda` | – | tanda organisme (hama terlihat, miselium, spora, eksudat bakteri) |
| `bioekologi` | ya | siklus hidup, perkembangbiakan, penyebaran/penularan, kondisi lingkungan |
| `faktor_pemicu` | – | array |
| `ambang` | – | `{ teks, sumber }` — **hanya bila ada sumber resmi/ilmiah**; selain itu `null` |
| `pengendalian` | ya | objek: `pencegahan` (kultur teknis, sanitasi, varietas tahan, benih sehat, rotasi), `hayati`, `mekanis_fisik` (array), `kimia` (`{ catatan, bahan_aktif[] }`). Minimal `pencegahan` dan `kimia.catatan` terisi |
| `vektor` | – | penyakit virus/fitoplasma/bakteri tertular serangga: teks, mis. "Kutu kebul (_Bemisia tabaci_), persisten" |
| `musuh_alami` | – | array |
| `status` | – | array: "OPT utama …", "OPT penting …", "OPTK A1"/"OPTK A2" (hanya bila tercantum di Permentan tentang jenis OPTK), "invasif" |
| `sebaran` | – | teks sebaran di Indonesia |
| `terkait` | – | array slug OPT lain di `src/data/opt/` (vektor ↔ penyakit, hama sekerabat) |
| `halaman_terkait` | – | array URL artikel situs yang sudah ada (diawali `/`, diakhiri `/`) |
| `catatan` | – | teks |
| `sumber` | ya | ≥1 `{ judul, penerbit?, tahun?, url? }`; utamakan Kementan/BBPOPT/Balitbangtan/BRIN, jurnal, EPPO, CABI |
| `diperbarui` | ya | `YYYY-MM-DD` |

### Aturan isi

1. Bahasa Indonesia baku dan ramah petani; istilah teknis dijelaskan singkat.
2. **Teks polos** (tanpa HTML). Nama ilmiah di dalam teks boleh diapit garis bawah `_Nama ilmiah_` → dirender miring.
3. **PHT dulu**: urutan pengendalian selalu pencegahan → hayati → mekanis/fisik → kimia (pilihan terakhir, bila melewati ambang).
4. **Pestisida**: `bahan_aktif` hanya contoh yang disebut sumber resmi/ilmiah untuk sasaran itu dan terdaftar di Indonesia.
   Jangan mencantumkan bahan aktif yang dilarang (mis. endosulfan, DDT, aldrin, dieldrin, klordan, heptaklor, metil bromida untuk lapangan, karbofuran untuk sayuran)
   dan **jangan menulis dosis** — arahkan ke label. Bila ragu, kosongkan `bahan_aktif` dan cukup isi `catatan`.
5. Angka (siklus hidup, ambang, kehilangan hasil) harus ada di sumber; jangan mengarang. Bila sumber berbeda, tulis rentang.
6. Rodentisida, moluskisida, herbisida: sebut golongan/cara kerja, utamakan cara non-kimia; untuk tikus utamakan gropyok, TBS/LTBS, burung hantu (_Tyto alba_).
7. Gulma: isi `ciri`, `dampak`, dan pengendalian (preventif, mekanis, kultur teknis/mulsa/tanaman penutup tanah, hayati bila ada, herbisida berdasarkan golongan/cara kerja HRAC; tanpa dosis).

### Validasi build (`loadOpt`)

Galat: kolom wajib kosong; `kategori`/`golongan` tidak dikenal; slug ≠ nama berkas; slug ganda; `tanaman_inang` tidak ada di komoditas/pohon;
`terkait` menunjuk slug yang tidak ada; `sumber` kosong/tanpa `judul`; url sumber tidak diawali http(s); `ringkas` > 260 karakter;
ada tag HTML (`<`…`>`) di kolom teks. Peringatan: tanaman di `src/data/komoditas|pohon` yang belum punya satu pun OPT; `halaman_terkait`
yang belum ada halamannya; `ambang` tanpa `sumber`.

---

## 2. Halaman & URL

| URL | Isi |
|---|---|
| `/opt/` | Indeks bagian (dari `src/content/opt/_index.html`) — berisi panel `opt-indeks` |
| `/opt/<artikel>/` | Artikel bagian OPT (`src/content/opt/*.html`) |
| `/opt/hama/`, `/opt/penyakit/`, `/opt/gulma/` | Daftar per kategori, dikelompokkan per `golongan` |
| `/opt/hama/<slug>/` (dst. sesuai kategori) | Halaman satu OPT |
| `/opt/tanaman/` | Indeks tanaman (pangan, hortikultura, perkebunan, kehutanan) dengan jumlah OPT |
| `/opt/tanaman/<slug-tanaman>/` | Semua OPT satu tanaman, dikelompokkan hama / penyakit / gulma |

Nama artikel di `src/content/opt/` tidak boleh `hama`, `penyakit`, `gulma`, atau `tanaman` (bentrok URL → galat build).

### Halaman satu OPT

- Remah roti: Beranda › Hama, Penyakit & Gulma › Hama|Penyakit|Gulma › Nama.
- `h1` = nama; di bawahnya nama ilmiah (miring) + penulis takson; lencana kategori, golongan, status.
- Lead = `ringkas`. Daftar isi otomatis.
- Bagian (h2): **Tanaman yang diserang** (chip ke halaman komoditas/pohon + tautan ke `/opt/tanaman/<slug>/`) ·
  **Gejala** (atau **Ciri pengenal** untuk gulma) · **Tanda** · **Bioekologi** · **Faktor pemicu** · **Ambang pengendalian** ·
  **Pengendalian terpadu** (4 sub-bagian h3 berurutan; kimia dalam `callout warn` berisi `catatan` + daftar bahan aktif + kalimat baku:
  "Selalu baca label, pakai alat pelindung diri, dan patuhi batas waktu sebelum panen.") · **Vektor** · **Musuh alami** ·
  **Sebaran & status** · **OPT terkait** (kartu) · **Bacaan terkait** (dari `halaman_terkait` + `/budidaya/pengendalian-hama-terpadu/` + `/budidaya/pestisida-aman/` bila ada) · Sumber.
- Disclaimer situs di akhir. JSON-LD: `BreadcrumbList` + `Article` dengan `about: { "@type": "Taxon", "name": nama_ilmiah }`.
- Tautan ke kalkulator `/kalkulator/intensitas-serangan/` bila halaman itu ada (`ctx.pageUrls`).

### Halaman per tanaman `/opt/tanaman/<slug>/`

`h1` "Hama, penyakit, dan gulma <nama tanaman>"; lead menyebut jumlah per kategori; tabel ringkas
(Nama → tautan, Nama ilmiah, Kategori, Bagian diserang, Fase rentan); lalu kartu per kategori (nama, nama ilmiah, `ringkas`).
Tautan ke halaman budidaya tanaman (`halaman` di data komoditas/pohon) dan ke peta potensi bila komoditas itu dipetakan.

### Panel konten

- `<div data-panel="opt" data-tanaman="padi-sawah"></div>` (alias `data-komoditas` / `data-pohon`) → panel bergaya `section.panel`
  berjudul "Hama, penyakit & gulma utama", tabel maksimal 12 baris (urut: status "utama" dulu, lalu hama, penyakit, gulma; lalu nama),
  tombol "Lihat semua OPT <nama>" ke `/opt/tanaman/<slug>/`.
- `<div data-panel="opt-indeks"></div>` → untuk `/opt/`: (1) tiga kartu kategori dengan jumlah; (2) daftar tanaman per kelompok
  (Pangan, Hortikultura, Perkebunan, Kehutanan) berupa chip `Nama (jumlah)` ke `/opt/tanaman/<slug>/`; (3) daftar A–Z semua OPT
  (nama + nama ilmiah) dalam `<details>` agar halaman tidak terlalu panjang.

### Sisipan otomatis (`optAfterArticle`)

Untuk artikel yang URL-nya sama dengan `halaman` sebuah komoditas atau pohon yang punya ≥1 OPT, dan badan artikel **belum**
memuat `data-panel="opt"`: kembalikan HTML panel `opt` untuk tanaman tersebut (bila beberapa komoditas berbagi satu halaman,
satu panel per komoditas). Selain itu kembalikan `''`.

---

## 3. Data turunan & JSON

- Dataset `opt-tanaman` (kategori `budidaya`, judul "Organisme pengganggu tanaman (OPT) per tanaman"): satu baris per **pasangan**
  OPT × tanaman inang. Kolom: `tanaman`, `kelompok`, `opt`, `nama_ilmiah`, `kategori`, `golongan`, `bagian_diserang`, `fase_rentan`, `halaman`.
  `sumber.nama` = "Serum78 — dihimpun dari pustaka perlindungan tanaman (lihat halaman tiap OPT)"; `halaman: '/opt/'`.
- `/data/opt.json` (dipakai aplikasi & peneliti):
  ```json
  { "versi": "2026-11-19", "jumlah": 190,
    "opt": [ { "slug": "...", "nama": "...", "nama_ilmiah": "...", "kategori": "hama", "golongan": "serangga",
               "tanaman_inang": ["padi-sawah"], "bagian_diserang": ["..."], "ringkas": "...", "url": "/opt/hama/<slug>/" } ] }
  ```
- Indeks pencarian: setiap halaman OPT (`t` = "Nama (nama ilmiah)", `c` = "OPT", `k` = nama_lain + nama tanaman inang),
  halaman kategori dan halaman per tanaman. Semua halaman bangkitan masuk `sitemap.xml`.
- Peta situs: bagian "Hama, Penyakit & Gulma — basis data" berisi tautan kategori dan per tanaman (bukan 200 tautan OPT; cukup per tanaman).

---

## 4. Antarmuka build (`build/lib/opt.mjs`)

Dipanggil oleh `build/build.mjs` (kaitan sudah terpasang — **jangan ubah build.mjs**; minta perubahan lewat laporan):

```js
export function loadOpt(root, report, data)      // → { daftar: [...], bySlug: {slug: opt}, byTanaman: {slugTanaman: [opt]} }
export function optUrls(ctx)                      // → semua URL bangkitan (bukan /opt/ itu sendiri)
export function optDatasets(ctx)                  // → [dataset opt-tanaman] (format sama seperti dataset statistik: slug, judul, deskripsi, kategori, sumber, kolom, baris)
export function optAfterArticle(ctx, page, html)  // → string HTML atau ''
export function renderOpt(ctx, api)               // menulis halaman & JSON
export function optSitemapHtml(ctx)               // → potongan HTML
```
`api` = `{ put(relPath, html), searchIndex, sitemap, report, allLinks, pages, articles, datasets, sectionPages(slug), pageListHtml(list), sourcesHtml(sources), HAS_CALC_CSS }`.
- Halaman dirender dengan `renderDocument` dari `./layout.mjs` (`active: ''`), `breadcrumbHtml`, `breadcrumbLd`, `icon`, `iconBox` — pola sama seperti halaman dataset di `build.mjs`.
- `sourcesHtml` menerima `[{ title, publisher, year, url, note }]` → petakan dari `sumber` (judul→title, penerbit→publisher, tahun→year).
- Daftarkan panel `opt` dan `opt-indeks` dengan `registerPanel()` dari `./panels.mjs` saat modul dimuat.
- Semua teks lolos `esc()`; ubah `_..._` menjadi `<em>…</em>` **sesudah** escape. Tidak ada atribut `style`, `on*`, atau skrip sebaris (CSP).
- Tautan internal yang dirender modul dicatat ke `api.allLinks` (`{ from: 'opt:<slug>', href }`) agar diperiksa build.

## 5. Tampilan

Pakai komponen yang ada (`.cards`, `.card`, `.badge`, `.chips`/`.chip`, `.table-wrap`, `section.panel`, `.callout`, `.page-list`).
Gaya baru ditaruh di akhir `src/assets/css/app.css` dalam satu blok `/* === OPT === */` (mis. `.opt-ilmiah`, `.opt-meta`). Harus nyaman
di 320 px (tanpa gulir mendatar) sampai desktop, dan berfungsi di mode gelap (pakai token `--c-*`).

## 6. Uji

`build/test/opt.test.mjs` (node:test, tanpa dependensi) dengan fixture di `build/test/fixtures/opt/`: validasi (kolom wajib, inang tak dikenal,
HTML terlarang), pengelompokan per tanaman, urutan panel, pemetaan `_miring_` → `<em>` setelah escape, dan bentuk `/data/opt.json`.
Jalankan: `node --test build/test/`.

## 7. Aplikasi

`app/lib/data-situs.mjs` memuat `/data/opt.json` (lihat SPEK-PENDATAAN-PETANI §8): formulir *Pengamatan OPT* menawarkan saran nama OPT
(datalist) sesuai komoditas musim tanam dan mengisi `jenis_opt` otomatis.

## 8. Artikel bagian OPT (`src/content/opt/`)

`_index.html` (pengantar + `<div data-panel="opt-indeks"></div>`) dan artikel dengan `group` dari `_sections.json`
("Dasar OPT", "Pengamatan & Ambang", "Pengendalian", "Regulasi & Karantina"), mengikuti `docs/PANDUAN-KONTEN.md`.

## 9. Kalkulator intensitas serangan

`/kalkulator/intensitas-serangan/` — rumus kerusakan **mutlak** I = n/N × 100% dan **tidak mutlak**
I = Σ(nᵢ × vᵢ) / (Z × N) × 100% (skor kerusakan dengan bobot vᵢ, Z = skor tertinggi), plus kategori serangan yang bersumber.
Spesifikasi teknis mengikuti `docs/SPEK-KALKULATOR.md`.
