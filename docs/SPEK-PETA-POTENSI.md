# Spesifikasi: Peta potensi lahan & hasil pertanian (klaster A/B/C)

Peta per provinsi yang mengelompokkan wilayah Indonesia ke **Klaster A (potensi tinggi)**, **Klaster B (potensi sedang)**,
dan **Klaster C (potensi rendah)** untuk **padi, bawang merah, cabai besar (cabai merah), dan cabai rawit**, berdasarkan
**hasil** (produktivitas & skala produksi BPS) dan **kondisi tanah** (kelas kesuburan alami indikatif). Ditambah peta
**kesuburan tanah** per provinsi dan **status kesuburan tanah per bidang lahan** (metode Pusat Penelitian Tanah 1995) untuk
kalkulator dan aplikasi pendataan.

Pemilik berkas:
- **Data**: `src/data/statistik/{bawang-merah,cabai-besar,cabai-rawit}-provinsi.json`, `src/data/potensi/lahan-provinsi.json`,
  `src/data/kriteria/status-kesuburan-ppt.json` → tim data.
- **Siap pakai** (jangan diubah tanpa alasan): `src/data/wilayah/{provinsi,kabupaten}.json`, `src/data/peta/indonesia-provinsi{,-ringan}.json`,
  `src/data/potensi/_konfigurasi.json`, `src/data/statistik/padi-provinsi-2025.json`.
- **Kode build**: `build/lib/peta.mjs`, `build/test/peta.test.mjs`, `build/test/fixtures/peta/`, `src/assets/css/peta.css`, `src/assets/js/peta.js` → tim build peta.
- **Kesuburan & kalkulator**: `src/assets/js/kesuburan.js`, kalkulator `status-kesuburan` → tim kalkulator (§7).

---

## 1. Data siap pakai

### Wilayah — `src/data/wilayah/`
- `provinsi.json`: `{ judul, sumber[], provinsi: [{ slug, nama, nama_resmi, kode_bps, kode_kemendagri, pulau, ibukota }] }` — 38 provinsi.
  `nama` bergaya BPS ("DI Yogyakarta", "Kepulauan Bangka Belitung") dan sama dengan `app/lib/wilayah.mjs`. **Kode BPS dan Kemendagri
  berbeda untuk provinsi di Pulau Papua** (BPS: 91 Papua Barat, 92 Papua Barat Daya, 94 Papua, 95 Papua Selatan, 96 Papua Tengah,
  97 Papua Pegunungan; Kemendagri: 91 Papua, 92 Papua Barat, 93 Papua Selatan, 94 Papua Tengah, 95 Papua Pegunungan, 96 Papua Barat Daya).
  Kunci antarberkas selalu **`slug`**.
- `kabupaten.json`: `{ judul, catatan, sumber[], kabupaten: [{ kode: "35.07", nama: "Kabupaten Malang", jenis: "kabupaten"|"kota", provinsi: "<slug>" }] }` — 514 (416 kabupaten, 98 kota), kode Kemendagri.

### Geometri — `src/data/peta/`
- `indonesia-provinsi.json` (detail, ±45 KB path) dan `indonesia-provinsi-ringan.json` (±18 KB, untuk peta kecil).
- Format: `{ judul, catatan, sumber[], atribusi, proyeksi: { jenis: "equirectangular", lon0: 94.7, lat0: 6.3, skala: 21.413 },
  lebar: 1000, tinggi: 379, provinsi: [{ slug, nama, kode_bps, kode_kemendagri, d, bbox: [x0, y0, x1, y1], titik_label: [x, y] }] }`.
- `d` = path SVG siap pakai (koordinat piksel dalam `viewBox="0 0 1000 379"`, beberapa cincin per provinsi; gunakan `fill-rule="evenodd"`).
- Proyeksi titik (lintang, bujur) → piksel: `x = (bujur − lon0) × skala`, `y = (lat0 − lintang) × skala`.
- **Atribusi wajib** tampil di setiap peta: teks `atribusi` (geoBoundaries — © kontributor OpenStreetMap (ODbL) dan BPS/OCHA (CC BY 3.0 IGO)).

### Konfigurasi — `src/data/potensi/_konfigurasi.json`
Bobot indikator, ambang, label klaster, dan pemetaan setiap komoditas ke dataset statistiknya (`dataset`, `kolom`, `satuan`,
`faktor_produktivitas_t_ha`). Kode **membaca** konfigurasi ini — jangan menulis bobot/ambang langsung di kode.

## 2. Data yang disusun tim data

### Statistik hortikultura per provinsi — `src/data/statistik/<nama>.json`
`bawang-merah-provinsi.json`, `cabai-besar-provinsi.json`, `cabai-rawit-provinsi.json`. Format dataset statistik yang sama dengan
`padi-provinsi-2025.json` (`slug` = nama berkas, `judul`, `deskripsi`, `kategori: "hortikultura"`, `sumber: { nama, judul, url, diakses }`,
`tahun`, `kolom`, `baris`, `catatan`, opsional `grafik`). **Id kolom wajib persis**:

| id | label | satuan | tipe |
|---|---|---|---|
| `provinsi` | Provinsi | – | teks — sama persis dengan `nama` di `wilayah/provinsi.json` |
| `luas_panen` | Luas panen <tahun> | ha | angka, desimal 0 |
| `produksi` | Produksi <tahun> | ton | angka, desimal 0 (BPS sering memakai **kuintal** → konversi ke ton, tulis di `catatan`) |
| `produktivitas` | Produktivitas <tahun> | t/ha | angka, desimal 2 (= produksi ÷ luas panen bila BPS tidak menerbitkannya) |
| `produksi_sebelumnya` | Produksi <tahun−1> | ton | opsional |

38 baris (provinsi tanpa produksi: angka 0; tidak tersedia: `null` dan jelaskan di `catatan`), diurutkan produksi terbesar.
Tahun terbaru yang dipublikasikan BPS (2025 bila sudah ada; bila belum, 2024) — tulis di `tahun` dan judul.

### Kondisi tanah & lahan per provinsi — `src/data/potensi/lahan-provinsi.json`
```json
{
  "judul": "Kondisi tanah dan lahan pertanian per provinsi (indikatif)",
  "metode": "Penjelasan cara menetapkan kelas kesuburan alami ...",
  "diperbarui": "2026-11-19",
  "sumber": [ { "id": "bbsdlp-2015", "judul": "...", "penerbit": "...", "tahun": 2015, "url": "https://..." } ],
  "provinsi": [ {
    "provinsi": "aceh",
    "kesuburan": "sedang",
    "alasan": "1–2 kalimat mengapa kelasnya demikian",
    "tanah_dominan": ["Inceptisol", "Ultisol", "Entisol", "Andisol"],
    "tanah_situs": ["aluvial", "podsolik-merah-kuning", "andosol"],
    "kendala": ["..."], "keunggulan": ["..."],
    "iklim": "teks ringkas (curah hujan/bulan kering)",
    "luas_baku_sawah_ha": 214000, "luas_baku_sawah_tahun": 2019,
    "sumber_id": ["bbsdlp-2015"]
  } ]
}
```
- `provinsi` = slug wilayah; 38 entri. `kesuburan` ∈ `tinggi | sedang | rendah` (kesuburan **alami** tanah pertanian dominan —
  bukan produktivitas). `tanah_situs` = slug di `src/data/tanah/` (aluvial, andosol, grumusol, laterit, latosol, litosol, mediteran,
  organosol, podsol, podsolik-merah-kuning, regosol, renzina). `luas_baku_sawah_ha` hanya dari sumber resmi (Kementerian ATR/BPN), boleh `null`.

### Aturan status kesuburan PPT — `src/data/kriteria/status-kesuburan-ppt.json`
```json
{
  "judul": "Kombinasi sifat kimia tanah dan status kesuburan tanah",
  "sumber": [ { "judul": "Petunjuk Teknis Evaluasi Kesuburan Tanah", "penerbit": "Pusat Penelitian Tanah", "tahun": 1995, "url": "" } ],
  "catatan": "P₂O₅ dan K₂O memakai ekstrak HCl 25%; kelas tiap parameter dari src/data/kriteria/kriteria-tanah.json.",
  "parameter": [
    { "id": "ktk", "kriteria": "ktk", "label": "KTK" },
    { "id": "kb", "kriteria": "kb", "label": "Kejenuhan basa" },
    { "id": "p2o5", "kriteria": "p2o5_hcl", "label": "P₂O₅ HCl 25%" },
    { "id": "k2o", "kriteria": "k2o_hcl", "label": "K₂O HCl 25%" },
    { "id": "c_organik", "kriteria": "c_organik", "label": "C-organik" }
  ],
  "kelas_ringkas": { "Sangat tinggi": "T", "Tinggi": "T", "Sedang": "S", "Rendah": "R", "Sangat rendah": "R" },
  "ktk_sangat_rendah": "SR",
  "aturan": [
    { "no": 1, "ktk": "T", "kb": "T", "syarat": { "min_T": 2, "maks_R": 0 }, "status": "tinggi", "teks": "≥ 2 T tanpa R" },
    { "no": 30, "ktk": "SR", "kb": "*", "syarat": {}, "status": "sangat-rendah", "teks": "Semua kombinasi" }
  ]
}
```
- Kelas tiap parameter diambil dari `kriteria-tanah.json` (label kelas: Sangat rendah … Sangat tinggi), diringkas dengan `kelas_ringkas`;
  KTK "Sangat rendah" → `ktk_sangat_rendah` ("SR").
- `syarat` dihitung atas tiga parameter **P₂O₅, K₂O, C-organik**: `min_T|min_S|min_R` (jumlah ≥), `maks_T|maks_S|maks_R` (jumlah ≤),
  `tepat: { "T": 1, "S": 1, "R": 1 }` (jumlah persis), `lainnya: true` (sisa kombinasi dalam kelompok KTK/KB itu). `{}` = semua kombinasi.
- `ktk`/`kb`: `"T" | "S" | "R" | "SR" | "*"` atau array. Aturan dievaluasi **berurutan**; aturan pertama yang cocok menentukan `status`.
- `status` ∈ `sangat-tinggi | tinggi | sedang | rendah | sangat-rendah`. Setiap kombinasi KTK × KB × (P, K, C) harus menghasilkan tepat satu status (tim data menjamin kelengkapan; uji kalkulator memeriksanya).

## 3. Metode klaster (wajib persis; diuji)

Untuk tiap komoditas `c` di konfigurasi:
1. Cocokkan baris dataset ke provinsi lewat nama (abaikan besar/kecil huruf, spasi, titik; terima alias "D.I. Yogyakarta",
   "Daerah Istimewa Yogyakarta", "Kep. Bangka Belitung", "Kep. Riau", "DKI Jakarta"/"Daerah Khusus Jakarta"). Nama tak dikenal → **galat**.
2. Per provinsi: `luas`, `produksi`, `prod_t_ha` = produktivitas × `faktor_produktivitas_t_ha` (atau produksi/luas bila kosong).
   Status: tanpa baris / produksi `null` → `tanpa-data`; produksi 0 atau luas 0 → `tidak-berproduksi`.
   **Produktivitas gabungan** (opsional per komoditas, `produktivitas_gabungan: { periode, luas_panen: [kolom…], produksi: [kolom…] }`):
   P = Σ produksi ÷ Σ luas panen atas tahun yang luas panennya > 0 dan produksinya terisi; status, pangsa, dan skala produksi tetap
   dari kolom tahun terakhir. Konfigurasi situs: bawang merah, cabai besar, cabai rawit = gabungan 2023–2025 (kolom `luas_panen_2023`,
   `luas_panen_sebelumnya`, `luas_panen` / `produksi_2023`, `produksi_sebelumnya`, `produksi`; dua unduhan BDSP independen cocok
   persis), karena lonjakan satu tahun dari pencatatan satu kabupaten (mis. luas panen Rejang Lebong 2025 turun 77% sementara
   produksi turun 35%) sempat menaikkan Bengkulu ke Klaster A. Padi tetap satu tahun (BPS). Kolom yang disebut wajib ada → galat.
   `produktivitas_nasional_t_ha` = Σ produksi ÷ Σ luas panen pada periode yang sama (dipakai penanda mutu & teks).
3. `pangsa_persen` = produksi ÷ Σ produksi nasional × 100. Bila `< ambang_pangsa_minimum_persen` → status `kecil`, klaster **C**,
   tidak ikut standardisasi.
4. Himpunan dinilai **E** = provinsi lain dengan produksi > 0. Indikator: `P` = prod_t_ha — atau log10(prod_t_ha) bila
   `transformasi_produktivitas: "log10"` di konfigurasi —, `S` = log10(produksi),
   `F` = skor kesuburan (`skor_kesuburan` di konfigurasi: tinggi 3, sedang 2, rendah 1; data kosong → 2 + peringatan).
   Produktivitas 0 padahal produksi > 0 → dipakai produksi/luas + peringatan (log 0 tidak terdefinisi).
5. Nilai baku `z = (x − rata-rata) / simpangan baku populasi` atas E (simpangan baku 0 → z = 0), lalu bila
   `batas_nilai_baku` (angka > 0) diisi, tiap z dipotong ke `[−batas, +batas]` — **sesudah** rata-rata dan simpangan baku dihitung
   dari angka asli (bukan winsorisasi nilai mentah: pencilan tetap ikut menentukan rata-rata/simpangan baku, jadi masih dapat
   menggeser kelas provinsi lain yang dekat batas; teks halaman wajib menyatakannya). Konfigurasi situs: log10 dan ±2, karena
   tanpa itu satu pencilan (bawang merah Bali ±30 t/ha) menjadi satu-satunya Klaster A dan sentra besar (Jawa Tengah 27% produksi
   bawang merah) hanya B. Titik balik pada data 2023–2025: batas ≥ 2,3 → kembali "Bali saja" (dihitung & ditulis di halaman metode).
   Rujukan: OECD & JRC (2008), *Handbook on Constructing Composite Indicators*. Tidak diisi / `"linear"` / `null` = nilai baku biasa.
   Catatan reviu: winsorisasi nilai mentah sebelum z (praktik JRC/COIN) diuji dan tidak dipakai — bawang merah menjadi A8 dan
   Kalimantan Utara (angka Kota Tarakan ±28 t/ha tiap tahun) naik ke A cabai besar; hasilnya juga peka ambang.
6. `skor = bobot.produktivitas·z(P) + bobot.kesuburan·z(F) + bobot.skala_produksi·z(S)`.
7. Tiga kelas dengan **Jenks natural breaks** (optimal, pemrograman dinamis Fisher 1958: minimalkan jumlah kuadrat simpangan dalam kelas)
   atas `skor`. Bila |E| < 6 → bagi tiga menurut peringkat. Kelas tertinggi **A**, tengah **B**, terendah **C**.
8. `peringkat` = urutan skor menurun dalam E (1 = tertinggi); di luar E `null`.
9. Keluaran per provinsi × komoditas: `{ klaster: "A"|"B"|"C"|null, status: "dinilai"|"kecil"|"tidak-berproduksi"|"tanpa-data",
   skor, z: { produktivitas, kesuburan, skala }, nilai: { luas_panen, produksi, produktivitas_t_ha (dipakai skor),
   produktivitas_tahunan_t_ha, tahun_gabungan, pangsa_persen }, peringkat }`. `tanpa-data`/`tidak-berproduksi` → `klaster: null`.
10. **Uji kepekaan** (`ujiKepekaan`, OECD & JRC 2008 langkah 7): hitung ulang dengan bobot tiap indikator ±`kepekaan.langkah_bobot`
    (0,10; satu per satu, dinormalkan ke jumlah 1) × batas nilai baku {b − `langkah_batas`, b, b + `langkah_batas`} (0,25) → 7 × 3 = 21
    varian termasuk konfigurasi situs. **Varian yang menyusutkan Klaster A menjadi satu provinsi** (padahal dasarnya > 1) — keadaan
    "satu pencilan menjadi satu-satunya Klaster A" yang justru dicegah pemotongan — **tidak dihitung** (`ditolak`), sama seperti nilai
    baku biasa ditolak; aturan ini berlaku sama untuk varian bobot maupun batas (reviu integrasi: aturan campuran sebelumnya menghitung
    varian bobot yang jatuh ke "Bali saja" tetapi menghentikan batas tepat sebelum titik balik). Provinsi dinilai yang kelasnya sama
    di < `ambang_sama` (80%) varian yang dihitung = **dekat batas** (+ `kelas_alternatif`). Halaman metode menulis jumlah varian yang
    ditolak dan titik balik `batasBalik` beserta jaraknya dari batas terlonggar yang diuji (dihitung, bukan teks tetap); halaman
    komoditas menyebut provinsi yang Klaster A-nya bergantung pada pemotongan itu.
11. **Penanda mutu data** (`tandaiMutu`, hanya tampilan — angka resmi tetap dipakai skor): produktivitas **provinsi dinilai** > `mutu_data.rasio_tinggi`
    (2) × atau < `rasio_rendah` (0,25) × produktivitas nasional periode yang sama → keterangan "× nasional" + `klaster_tanpa`
    (kelas bila z(P) = 0 dengan batas Jenks tetap, diisi bila berbeda). Asal-usul angka (Kerinci, Bangli, Tarakan, Mamuju) ditulis
    di catatan dataset. Aturan "tandai lalu keluarkan dari rata-rata/simpangan baku" diuji reviu dan ditolak (Kalimantan Utara naik ke
    A cabai besar; Klaster A bawang merah membengkak 5 → 8).
12. Pelengkap transparansi di loadPeta: `biasa` (Klaster A dengan nilai baku biasa, untuk contoh pencilan yang sahih di halaman
    metode — kalimat "satu-satunya Klaster A" hanya bila memang begitu), `batasBalik` (titik balik di atas), `aTanpaKesuburan`
    (Klaster A bila bobot kesuburan 0 dan dua bobot lain dinaikkan sebanding; kalimatnya tampil bila berbeda).

Fungsi murni yang **diekspor dan diuji**: `jenks(values, k)` → batas kelas; `hitungKlaster(baris, kesuburanPerProvinsi, konfigurasi)`;
`ujiKepekaan(baris, kesuburan, konfigurasi, dasar)`; `tandaiMutu(dasar, konfigurasi)`. Aturan PPT diperiksa saat build dengan
`periksaAturan()` dari `src/assets/js/kesuburan.js` (fungsi yang sama dipakai kalkulator & aplikasi).

## 4. Peta SVG

Fungsi `svgPeta(geo, isi, opsi)` di `peta.mjs` menghasilkan `<figure class="peta">` berisi SVG sebaris (tanpa skrip/gaya sebaris — CSP):
- `<svg viewBox="…" role="img" aria-labelledby="<id>-judul <id>-desk">` + `<title>` + `<desc>` (ringkasan teks: jumlah & nama provinsi per klaster).
- Setiap provinsi: `<a href="/peta-potensi/provinsi/<slug>/" class="prov k-a" data-nama="…" data-info="…" aria-label="Jawa Timur: Klaster A">`
  `<path d="…" fill-rule="evenodd"><title>Jawa Timur — Klaster A</title></path></a>`.
- **Warna (tervalidasi; ordinal satu rona)** sebagai token CSS di `peta.css`, mode gelap memakai langkah sendiri:

  | Kelas | Terang | Gelap |
  |---|---|---|
  | Klaster A | `#1d5c30` | `#a6dcaf` |
  | Klaster B | `#3f8f52` | `#5fae70` |
  | Klaster C | `#86c08f` | `#2f6e40` |
  | Kesuburan tinggi | `#5e3a20` | `#e3c3a0` |
  | Kesuburan sedang | `#93633d` | `#b0845b` |
  | Kesuburan rendah | `#c49a72` | `#7a5233` |
  | Tanpa data / tidak berproduksi | isian `#ebe7da` + arsir 45° `#b9b3a1` | isian `#223027` + arsir `#3a4a3f` |

  Garis batas provinsi = warna permukaan (`--c-surface`) 0,6; fokus/hover: garis `--c-text` 1,5 + `outline` fokus yang terlihat.
  Arsir memakai `<pattern>` di `<defs>` SVG itu sendiri (id unik per peta) lewat **atribut** `fill="url(#…)"`.
  Mode gelap mengikuti pola selektor di `src/assets/css/app.css` (baca blok token mode gelap di sana dan tiru selektornya).
- **Identitas bukan hanya warna**: huruf klaster (A/B/C) di `titik_label` untuk provinsi yang bbox-nya ≥ 28 × 18 px
  (teks putih di A/B dan gelap di C pada mode terang; kebalikannya di mode gelap), legenda teks dengan jumlah provinsi, dan tabel lengkap.
- Legenda HTML di `<figcaption>`: sampel warna + "Klaster A — potensi tinggi (9 provinsi)" dst. + "Tanpa data" bila ada; lalu baris atribusi kecil.
- Tooltip: `src/assets/js/peta.js` (modul) menampilkan `data-nama` + `data-info` dekat penunjuk saat hover dan dekat provinsi saat fokus
  keyboard; Escape menutup. Tanpa JS, `<title>` tetap jadi tooltip bawaan.
- Peta lokasi (halaman provinsi): `viewBox` = bbox provinsi diperlebar 25% (minimal 160 × 100 px), hanya provinsi yang bbox-nya beririsan
  yang digambar; provinsi itu kelas `sorot` (`--c-primary`), lainnya `redup` (`--c-surface-3`).
- Responsif: SVG `width: 100%; height: auto`; tidak boleh gulir mendatar di 320 px.

## 5. Halaman (semua dibangkitkan `peta.mjs`, `active: 'peta'`)

| URL | Isi |
|---|---|
| `/peta-potensi/` | Pengantar ("Indonesia luas; tiap daerah punya kesuburan tanah berbeda"), arti Klaster A/B/C, **small multiples**: 4 peta komoditas + 1 peta kesuburan (geometri ringan, grid 1 kolom → 2 kolom ≥ 760 px), masing-masing dengan legenda+jumlah dan tautan "Peta & tabel lengkap"; tabel ringkas 38 provinsi × (kesuburan, padi, bawang merah, cabai besar, cabai rawit); widget agregat pendataan petani (§6); tautan metode, data, dan aplikasi |
| `/peta-potensi/<komoditas>/` | `padi`, `bawang-merah`, `cabai-merah`, `cabai-rawit`: peta detail + legenda; daftar provinsi per klaster (teks); tabel 38 provinsi (peringkat, provinsi→tautan, klaster, skor, produktivitas t/ha, produksi, luas panen, pangsa %, kesuburan) diurutkan skor; grafik batang 10 provinsi produksi terbesar (`barChart` dari `panels.mjs`); ringkasan metode; tautan ke dataset `/data/<dataset>/`, halaman budidaya komoditas, `/opt/tanaman/<slug>/` (bila ada), kalkulator kebutuhan tanam |
| `/peta-potensi/kesuburan-tanah/` | Peta kesuburan tanah per provinsi (rona cokelat) + tabel (kelas, tanah dominan → tautan halaman tanah, kendala, keunggulan, iklim, luas baku sawah) + penjelasan bahwa kelas ini indikatif, dan bahwa status kesuburan **bidang lahan** diukur dengan uji tanah metode PPT 1995 (tautan ke `/kalkulator/status-kesuburan-tanah/` dan `/tanah/uji-tanah/` bila ada) |
| `/peta-potensi/metode/` | Metode lengkap: indikator, rumus, bobot (dibaca dari konfigurasi), Jenks, ambang pangsa, keterbatasan (rata-rata provinsi menutupi variasi lokal; kelas tanah indikatif; produktivitas juga dipengaruhi irigasi & manajemen; tahun data), cara aplikasi menentukan klaster bidang lahan (uji tanah PPT → klaster provinsi komoditas → kesuburan provinsi), rujukan (BPS; sumber lahan-provinsi; PPT 1995; Jenks 1967; Fisher 1958; geoBoundaries) |
| `/peta-potensi/provinsi/<slug>/` | 38 halaman: peta lokasi; fakta (ibu kota, pulau, jumlah kabupaten/kota + daftar dalam `<details>`); kondisi tanah (kelas, alasan, tanah dominan, kendala, keunggulan, iklim); tabel klaster per komoditas (klaster, peringkat nasional, produktivitas, produksi, luas panen); "Komoditas unggulan" = yang berklaster A; widget agregat pendataan petani untuk provinsi itu; tautan ke peta tiap komoditas |

Setiap halaman: remah roti, JSON-LD (`BreadcrumbList`; halaman komoditas & kesuburan juga `Dataset` dengan `spatialCoverage: "Indonesia"`),
masuk indeks pencarian & sitemap, disclaimer situs, atribusi peta. Bagian beranda (`petaHomeSection`): peta mini padi (geometri ringan),
legenda, 2–3 fakta (mis. jumlah provinsi klaster A padi), tombol "Buka peta potensi" dan "Daftarkan petani & lahan" (`/aplikasi/petani/baru`).
Peta situs (`petaSitemapHtml`): tautan semua halaman peta.

## 6. JSON keluaran & dataset turunan

- `/data/wilayah.json`: `{ versi, provinsi: [{ slug, nama, kode_bps, kode_kemendagri, pulau, ibukota }], kabupaten: [{ kode, nama, jenis, provinsi }] }`.
- `/data/potensi.json`: `{ versi, bobot, ambang_pangsa_minimum_persen, transformasi_produktivitas, batas_nilai_baku,
  kepekaan: { varian, langkah_bobot, batas_diuji, ambang_sama } | null, mutu_data: { rasio_tinggi, rasio_rendah }, label_klaster, metode,
  komoditas: [{ slug, nama, komoditas_situs: [...], tahun, dataset, satuan_produksi, halaman, periode_produktivitas, produktivitas_nasional_t_ha }],
  provinsi: { "<slug>": { nama, kesuburan: "tinggi"|"sedang"|"rendah"|null, klaster: { "<komoditas>": "A"|"B"|"C"|null }, status: {…}, skor: {…},
  peringkat: {…}, dekat_batas: { "<komoditas>": true|false|null }, kelas_alternatif: { "<komoditas>": [...] },
  mutu: { "<komoditas>": { rasio_nasional, klaster_tanpa } | null } } } }`. Aplikasi menambahkan keterangan dalam kurung (dipisah titik
  koma) pada sumber klaster bidang lahan yang memakai klaster provinsi: "produksi sangat kecil" (status kecil), "dekat batas kelas"
  (dekat_batas), dan "produktivitas <r>× nasional, tanpa angka ini Klaster <K>" (mutu).
- `/data/peta-provinsi.json`: geometri detail `{ atribusi, proyeksi, lebar, tinggi, provinsi: [{ slug, nama, d, bbox, titik_label }] }`.
- `/data/status-kesuburan-ppt.json`: salinan `src/data/kriteria/status-kesuburan-ppt.json` (bila ada).
- Dataset turunan (Pusat Data): `klaster-potensi-provinsi` (kategori `lahan`; kolom provinsi, pulau, kesuburan, lalu per komoditas klaster, skor, & catatan "dekat batas"/"× nasional"),
  `kondisi-tanah-provinsi` (kategori `tanah`), `kabupaten-kota-indonesia` (kategori `lahan`; kode, nama, jenis, provinsi).
- Widget agregat pendataan: `<div class="petani-ringkas" data-src="/api/petani/ringkas" data-provinsi="<slug opsional>">` diisi `peta.js`
  dari API (format di SPEK-PENDATAAN-PETANI §9). Bila API gagal/kosong: tampilkan teks "Belum ada data pendataan yang bisa ditampilkan."

## 7. Status kesuburan tanah — `src/assets/js/kesuburan.js` (dipakai kalkulator, build, dan aplikasi)

Modul ES tanpa dependensi, fungsi murni:
```js
export const LABEL_STATUS = { 'sangat-tinggi': 'Sangat tinggi', tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', 'sangat-rendah': 'Sangat rendah' };
export function kelasParameter(kriteria, idKriteria, nilai)   // → label kelas di kriteria-tanah.json ("Sedang") atau null
export function statusKesuburan(nilai, kriteria, aturan)       // nilai: { ktk, kb, p2o5_hcl, k2o_hcl, c_organik }
  // → { status: 'sedang'|…|null, kelas: { ktk: 'T', kb: 'S', p2o5: 'R', k2o: 'S', c_organik: 'S' }, label: { ktk: 'Tinggi', … },
  //     aturan: { no, teks } | null, kurang: ['kb', …] }   (status null bila ada parameter kosong → `kurang` berisi id-nya)
export function klasterDariStatus(status)                      // tinggi/sangat-tinggi → 'A', sedang → 'B', rendah/sangat-rendah → 'C', lain → null
```
Batas kelas: nilai di antara dua batas (mis. 0,9995) masuk kelas yang `min`-nya ≤ nilai terdekat; bandingkan dengan `min` kelas berikutnya.
Kalkulator `/kalkulator/status-kesuburan-tanah/` (berkas `src/content/kalkulator/status-kesuburan-tanah.html`, modul kalkulator
`status-kesuburan`) memuat `/data/kriteria-tanah.json` dan `/data/status-kesuburan-ppt.json`, menampilkan kelas tiap parameter, status,
aturan yang dipakai, arti klaster bidang (A/B/C), dan saran umum (mis. pengapuran bila KB rendah, bahan organik bila C-organik rendah) —
mengikuti `docs/SPEK-KALKULATOR.md`.

## 8. Uji

`build/test/peta.test.mjs` (node:test) dengan fixture `build/test/fixtures/peta/`: `jenks` (kasus diketahui; n < 6; nilai sama),
`hitungKlaster` (ambang pangsa, tanpa-data, tidak-berproduksi, urutan A > B > C, bobot dari konfigurasi), pencocokan nama provinsi
(alias & galat), dan `svgPeta` (38 `<a class="prov">`, tanpa atribut `style`/`on*`, id pola unik). `kesuburan.js` diuji di
`src/assets/js/kalkulator/test/` (contoh tabel PPT + kelengkapan semua kombinasi dengan aturan sebenarnya).
