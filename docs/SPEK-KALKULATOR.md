# Spesifikasi Kalkulator Serum78

14 kalkulator interaktif berbahasa Indonesia, berjalan sepenuhnya di browser (tanpa server),
mobile-first, tanpa pustaka luar. Pemilik: agen **kalkulator**.

## Berkas
- Halaman: `src/content/kalkulator/<id>.html` (format konten biasa, lihat `docs/PANDUAN-KONTEN.md`;
  `sources` tidak wajib tetapi cantumkan bila rumus dari pustaka). Badan halaman memuat **satu**
  `<div data-widget="kalkulator" data-kalkulator="<id>"></div>` di awal, lalu bagian *Cara memakai*,
  *Rumus* (`div.formula`), *Contoh perhitungan* (cocok dengan nilai bawaan), *Catatan*, tautan terkait.
  Tambahkan `_index.html` untuk bagian kalkulator.
- JavaScript: `src/assets/js/kalkulator/`
  - `index.js` — titik masuk (dimuat otomatis oleh build sebagai `<script type="module">` pada setiap
    halaman yang berisi `data-widget="kalkulator"`). Cari semua `[data-widget="kalkulator"]`, baca
    `data-kalkulator` & `data-preset`, lalu muat modulnya lewat **peta impor literal**:
    `const MOD = { 'kebutuhan-tanam': () => import('./kebutuhan-tanam.js'), … }`
    (build menambahkan `?v=versi` otomatis pada string impor relatif literal — jangan merakit nama
    berkas secara dinamis).
  - `core.js` — utilitas DOM bersama (buat elemen, field angka, pilihan satuan, render hasil,
    sinkron parameter URL, tombol salin tautan/cetak, unduh CSV via Blob).
  - `rumus.js` — **fungsi murni** tambahan (tanpa DOM) yang belum ada di `../agro.js`.
  - `<id>.js` — satu modul per kalkulator, `export function mount(el, { preset, params })`.
  - `test/*.test.mjs` — uji `node --test` untuk `rumus.js` dan fungsi murni lain (wajib).
- CSS tambahan (opsional): `src/assets/css/kalkulator.css` (otomatis dimuat di halaman berwidget).
  Utamakan kelas yang sudah ada di `app.css`: `calc calc-head calc-body calc-grid field hint
  input-unit unit calc-result calc-note stat-grid stat stat-value stat-unit stat-label table-wrap
  btn btn-secondary btn-sm btn-row badge chips chip callout`.

## Aturan teknis
- Modul ES; jalan di Chrome/Edge/Firefox/Safari 2 tahun terakhir dan Chrome Android lama (≥ 90).
- **CSP ketat**: tanpa skrip inline, tanpa `eval`/`new Function`, tanpa `style=""` maupun
  `el.style.*` untuk tata letak (pakai kelas; atribut SVG boleh). Jangan menyisipkan teks pengguna
  dengan `innerHTML` — gunakan `textContent` atau escape.
- Impor rumus inti dari `../agro.js` (`populasiPerM2`, `dosisKeKgHa`, `haraDariPupuk`,
  `pupukUntukHara`, `kebutuhanKapurAlDd`, `koreksiKadarAir`, `produktivitasUbinan`, `volumePohon`,
  `volumeKayuBulat`, `konversiLuas`, `parseAngka`, `fmt`, `fmtRentang`, `fmtRentangJumlah`,
  `fmtRupiah`, `FAKTOR`, `LABEL_HARA`). Jangan mengubah `agro.js`; bila ada bug, laporkan.
- Masukan angka: `<input type="text" inputmode="decimal">` + `parseAngka` (terima `12,5` dan `12.5`,
  `1.250` = seribu dua ratus lima puluh). Tampilkan pesan galat yang ramah di bawah field
  (`.field .error`, `aria-invalid`). Hitung ulang otomatis saat input berubah (debounce ±200 ms) —
  tidak perlu tombol "Hitung".
- Hasil dalam wadah `aria-live="polite"`. Format angka id-ID.
- Data diambil dengan `fetch` (same-origin, cache di memori): `/data/komoditas.json`,
  `/data/pupuk.json`, `/data/pohon.json`, `/data/satuan.json`, `/data/kriteria-tanah.json`.
  Struktur = `docs/SKEMA-DATA.md`; `komoditas.json` menambahkan `populasi_m2` pada setiap pola.
  Saat data agen lain belum lengkap, kalkulator harus tetap berfungsi (pilihan "Kustom/manual").
- Simpan masukan di parameter URL (`history.replaceState`) agar hasil bisa dibagikan; baca saat
  dimuat. Parameter wajib didukung: `kebutuhan-tanam?k=<slug komoditas>&luas=<angka>&satuan=<kode>`,
  `bibit-pohon?p=<slug pohon atau komoditas tahunan>`, `jadwal-tanam?k=<slug>`.
- Sediakan tombol **Salin tautan hasil** dan **Cetak** (memanggil `window.print()`; gaya cetak sudah ada).

## Daftar kalkulator

| id | Grup | Isi |
|---|---|---|
| `kebutuhan-tanam` | Tanam, Bibit & Air | **Unggulan.** Pilih komoditas (dikelompokkan pangan/hortikultura/perkebunan) + pola tanam (dari data, atau "Kustom": tipe + jarak) + luas (angka + satuan dari `satuan.json`) + isi per lubang + % sulaman + daya tumbuh benih (opsional). Keluaran: titik tanam, bibit (termasuk sulaman), benih (kg/g, dikoreksi daya tumbuh bila diisi), pupuk anorganik per jenis (kg total, karung 50 kg, gram per tanaman, gram per m²), alternatif pupuk, pupuk organik, kapur, total hara (N, P₂O₅, K₂O, S…), perkiraan hasil, serta ringkasan **per 1 m²**. Tampilkan sumber anjuran dan tautan ke halaman komoditas. |
| `populasi-tanaman` | Tanam, Bibit & Air | Tipe pola (persegi/segitiga/legowo/baris ganda) + jarak (cm/m) + lorong + baris per unit + luas → titik per m², per ha, per luas; pratinjau denah SVG kecil. |
| `jadwal-tanam` | Tanam, Bibit & Air | Komoditas + tanggal tanam (dan tanggal semai bila ada persemaian) → agenda: pemupukan (urai `pupuk.jadwal[].waktu` seperti "7–10 HST", "21 HST", "2 MST", "35–42 HST"), penyiangan bila ada di data, perkiraan panen dari `umur_panen`. Ekspor `.ics` (Blob) dan cetak. Pola waktu yang tak bisa diurai ditampilkan sebagai teks. |
| `kebutuhan-air` | Tanam, Bibit & Air | ETo (mm/hari, isian; beri rentang khas Indonesia 3–5 mm/hari dengan sumber), Kc per fase (preset beberapa tanaman dari FAO-56), luas, efisiensi irigasi (%) → ETc, kebutuhan air harian/mingguan (L, m³), per tanaman untuk irigasi tetes. |
| `dosis-pupuk` | Pupuk & Tanah | Mode A *kebutuhan hara → pupuk*: target N, P₂O₅, K₂O (kg/ha; isi otomatis dari komoditas bila dipilih) + luas + strategi (pupuk tunggal Urea/ZA + SP-36/TSP + KCl/ZK, atau NPK pilihan lalu ditambal pupuk tunggal) → kg tiap pupuk, karung, per m², biaya (harga/kg dapat diisi). Mode B *pupuk → hara*: daftar pupuk + kg → total hara per ha & per m². Tampilkan langkah hitungan. |
| `kebutuhan-kapur` | Pupuk & Tanah | Metode Al-dd (Kamprath): Al-dd (cmol/kg), faktor (1,5 umum; 2 tanaman peka), kedalaman olah (cm), berat isi (g/cm³), jenis kapur (kaptan/dolomit/kapur tohor — nilai setara CaCO₃ bersumber) → t/ha, kg per luas, g/m². Peringatan bila hasil > 4 t/ha (sebaiknya bertahap). |
| `kompos-cn` | Pupuk & Tanah | Hingga 6 bahan (preset: jerami padi, sekam, daun kering, rumput segar, serbuk gergaji, kotoran sapi, kotoran kambing, kotoran ayam, sisa sayuran, ampas tahu, dll. dengan %C, %N, kadar air **bersumber**, dapat disunting) + berat → C/N campuran (basis kering), saran penyesuaian menuju 25–30. |
| `larutan-semprot` | Pupuk & Tanah | Konsentrasi (ml/L atau g/L) × volume tangki → bahan per tangki; volume semprot (L/ha) × luas → jumlah tangki & total bahan; atau dari dosis per ha → konsentrasi. Catatan keselamatan & "ikuti label". |
| `ubinan` | Panen & Hasil | Ukuran ubinan (2,5 × 2,5 m bawaan, bisa diubah, atau jumlah rumpun × luas per rumpun untuk legowo), bobot ubinan (kg), kadar air saat timbang, kadar air acuan (14% GKG) → produktivitas GKP & GKG (t/ha), perkiraan produksi untuk luas tertentu, beras (rendemen %, bawaan bersumber). |
| `kadar-air` | Panen & Hasil | Bobot awal + KA awal + KA target → bobot akhir & susut; dan mode "hitung KA dari bobot basah & kering". |
| `usaha-tani` | Usaha Tani | Baris biaya dinamis (kategori: benih, pupuk, pestisida, tenaga kerja = HOK × upah, sewa lahan, alat & mesin, lainnya), produksi, harga → penerimaan, pendapatan, R/C, B/C, BEP harga, BEP produksi, per ha (dinormalisasi dari luas). Ekspor CSV. Contoh bawaan diberi label "contoh". |
| `bibit-pohon` | Kehutanan | Pilih pohon (`pohon.json`) atau komoditas tahunan (`komoditas.json` dengan `tipe_tanaman: "tahunan"`) atau kustom → pola (persegi/segitiga) & jarak (m) + luas + % sulaman + % cadangan persemaian → jumlah lubang, bibit tanam, bibit sulaman, total bibit; volume galian lubang (opsional, ukuran lubang dapat diisi). |
| `volume-kayu` | Kehutanan | Mode pohon berdiri: diameter setinggi dada (cm), tinggi bebas cabang/total (m), angka bentuk (bawaan 0,7; dapat diubah) → m³. Mode kayu bulat: diameter pangkal & ujung (cm) dan panjang (m) → rumus Smalian/Huber/Brereton. Daftar beberapa batang + total + nilai (harga/m³). |
| `konversi-luas` | Konversi | Nilai + satuan asal → semua satuan di `satuan.json` (dengan keterangan daerah) + konversi hasil (t/ha ↔ kg/m² ↔ kw/ha ↔ kg per bata/tumbak). |

## Mutu
- Setiap kalkulator punya **contoh perhitungan** di halamannya yang angkanya cocok persis dengan
  hasil kalkulator pada nilai bawaan (uji ini di `test/`).
- Uji `node --test src/assets/js/kalkulator/test/` lulus.
- Periksa di browser (Edge headless) pada lebar ±375 px dan desktop: tidak ada galat konsol,
  tidak ada geser horizontal halaman. Untuk viewport 375 px pakai halaman uji dengan
  `<iframe width="375">` (jendela Edge headless tidak bisa lebih sempit dari ±500 px).
