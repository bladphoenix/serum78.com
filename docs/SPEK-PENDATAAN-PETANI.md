# Spesifikasi: Pendataan petani & lahan (klaster A/B/C)

Modul baru di aplikasi (`/aplikasi/petani`) untuk mencatat **petani** beserta **lahannya**, lalu menandai setiap bidang lahan dengan
**Klaster A (potensi tinggi) / B (sedang) / C (rendah)**. Pengguna yang masuk (petani, penyuluh, ketua kelompok tani, peneliti) bisa
mendata banyak petani; admin melihat dan mengekspor semuanya. Publik hanya melihat **agregat anonim**.

Kolom yang diminta pemilik situs (label tampil persis, boleh diberi keterangan kecil):
**Nama · Alamat · Nomor HP · Email · Pekerjaan · Lahan · Jenis tanaman · Kepemilikan lahan · Status kepemilikan.**

Pemilik berkas: `app/**` (kecuali `app/views/shell.html` hasil build), `src/assets/css/aplikasi.css`, `src/assets/js/aplikasi.js`,
`src/content/halaman/kebijakan-privasi.html` (bagian pendataan petani). Jangan mengubah `build/**` atau `src/data/**`.

---

## 1. Model data — migrasi v2 (`app/lib/db.mjs`, tambahkan elemen kedua di `MIGRASI`)

```sql
CREATE TABLE petani (
  id INTEGER PRIMARY KEY,
  pengguna_id INTEGER NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,  -- pencatat
  nama TEXT NOT NULL,
  alamat TEXT,                 -- jalan/dusun, RT/RW
  desa TEXT, kecamatan TEXT,
  kabupaten_kode TEXT,         -- kode Kemendagri "35.07" (dari /data/wilayah.json)
  kabupaten TEXT,              -- nama saat disimpan
  provinsi TEXT NOT NULL,      -- slug provinsi ("jawa-timur")
  telepon TEXT,                -- dinormalkan: hanya angka, diawali 0 (mis. 081234567890)
  email TEXT,
  pekerjaan TEXT NOT NULL,
  pekerjaan_lain TEXT,
  kelompok_tani TEXT,
  persetujuan INTEGER NOT NULL CHECK (persetujuan = 1),
  catatan TEXT,
  dibuat TEXT NOT NULL, diperbarui TEXT NOT NULL
);
CREATE INDEX idx_petani_pengguna ON petani(pengguna_id);
CREATE INDEX idx_petani_provinsi ON petani(provinsi);

CREATE TABLE petani_lahan (
  id INTEGER PRIMARY KEY,
  petani_id INTEGER NOT NULL REFERENCES petani(id) ON DELETE CASCADE,
  nama TEXT,                                   -- label bebas, mis. "Sawah blok A"
  luas_m2 REAL NOT NULL CHECK (luas_m2 > 0 AND luas_m2 <= 1e9),
  jenis_lahan TEXT NOT NULL,                   -- opsi JENIS_LAHAN yang sudah ada
  komoditas TEXT NOT NULL,                     -- slug komoditas utama (jenis tanaman)
  komoditas_lain TEXT,                         -- daftar slug/nama dipisah koma (maks. 10)
  kepemilikan TEXT NOT NULL,                   -- KEPEMILIKAN_LAHAN
  status_kepemilikan TEXT NOT NULL,            -- STATUS_KEPEMILIKAN
  provinsi TEXT NOT NULL, kabupaten_kode TEXT, kabupaten TEXT, kecamatan TEXT, desa TEXT,
  lat REAL CHECK (lat IS NULL OR (lat >= -11.5 AND lat <= 6.5)),
  lng REAL CHECK (lng IS NULL OR (lng >= 94.5 AND lng <= 141.5)),
  jenis_tanah TEXT,                            -- slug /data/tanah.json (opsional)
  ph REAL, c_organik REAL, ktk REAL, kb REAL, p2o5_hcl REAL, k2o_hcl REAL,   -- uji tanah opsional
  catatan TEXT,
  dibuat TEXT NOT NULL, diperbarui TEXT NOT NULL
);
CREATE INDEX idx_petani_lahan_petani ON petani_lahan(petani_id);
CREATE INDEX idx_petani_lahan_provinsi ON petani_lahan(provinsi);
```
Tambahkan kedua tabel ke `KOLOM` (daftar putih). **Klaster tidak disimpan** — dihitung saat ditampilkan/diekspor dari data situs terbaru
(§4), sehingga ikut berubah bila data BPS/peta diperbarui.

## 2. Pilihan (`app/lib/opsi.mjs`)

- `PEKERJAAN`: `petani-pemilik` Petani pemilik (menggarap sendiri) · `petani-penggarap` Petani penggarap / penyewa · `buruh-tani` Buruh tani ·
  `pekebun` Pekebun · `peternak` Peternak · `penyuluh` Penyuluh pertanian · `pedagang` Pedagang hasil pertanian · `wiraswasta` Wiraswasta ·
  `karyawan` Karyawan / pegawai · `pelajar` Pelajar / mahasiswa · `lainnya` Lainnya (isi `pekerjaan_lain`).
- `KEPEMILIKAN_LAHAN` (cara menguasai lahan): `milik` Milik sendiri · `sewa` Sewa · `bagi-hasil` Bagi hasil (maro/mertelu) · `gadai` Gadai / sanda ·
  `pinjam` Pinjam / bebas sewa · `garapan` Garapan (tanah negara/perusahaan) · `adat` Tanah adat / ulayat · `lainnya` Lainnya.
  (Nilai lama `KEPEMILIKAN` tetap kompatibel.)
- `STATUS_KEPEMILIKAN` (bukti hak atas tanah): `shm` Sertifikat Hak Milik (SHM) · `sertifikat-lain` Sertifikat lain (HGB/HGU/Hak Pakai) ·
  `ajb` Akta Jual Beli (AJB) · `girik` Girik / Letter C / Petok D · `skt` Surat keterangan tanah dari desa · `adat` Pengakuan adat / ulayat ·
  `perjanjian` Perjanjian sewa / bagi hasil · `belum` Belum ada dokumen · `tidak-tahu` Tidak tahu.

## 3. Formulir & validasi

**Petani**: Nama* (2–120) · Alamat (≤ 200; jalan/dusun, RT/RW) · Desa/kelurahan · Kecamatan · Provinsi* (38, dari wilayah) ·
Kabupaten/kota* (harus milik provinsi terpilih; `<select>` dengan `<optgroup>` per provinsi tanpa JS, disaring sesuai provinsi dengan JS) ·
Nomor HP (opsional; terima `+62 812-3456-7890`, `62812…`, `0812…`; simpan angka diawali 0; 9–14 digit) · Email (opsional, format sah, ≤ 254,
huruf kecil) · Pekerjaan* (+ isian "pekerjaan lainnya" wajib bila `lainnya`) · Kelompok tani (opsional) · Catatan (≤ 1000) ·
**Persetujuan*** (kotak centang): "Petani yang didata telah memberi persetujuan agar datanya dicatat untuk pendataan dan pemetaan potensi
lahan sesuai Kebijakan Privasi (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi)."

**Lahan** (bidang pertama diisi di formulir yang sama saat membuat petani; bidang berikutnya lewat "Tambah lahan"):
Nama lahan (opsional) · Luas* + satuan (m², are, ha, dan satuan lokal dari `/data/satuan.json` lewat `DataSitus.faktorLuas()`) ·
Jenis lahan* · **Jenis tanaman*** (komoditas utama; `<select>` dari `/data/komoditas.json`, dikelompokkan pangan/hortikultura/perkebunan) ·
Tanaman lain (opsional) · **Kepemilikan lahan*** · **Status kepemilikan*** · Lokasi lahan: kotak "sama dengan alamat petani" (bawaan tercentang;
bila tidak, isi provinsi/kabupaten/kecamatan/desa lahan) · Koordinat (lat/lng opsional, batas wilayah Indonesia; tombol
"Pakai lokasi saya" memakai Geolocation API — sudah diizinkan `Permissions-Policy: geolocation=(self)`) · Jenis tanah (opsional) ·
Hasil uji tanah (opsional, `<details>`): pH H₂O, C-organik (%), KTK (cmol(+)/kg), KB (%), P₂O₅ HCl 25% (mg/100 g), K₂O HCl 25% (mg/100 g).

Pesan galat per kolom (pola formulir yang sudah ada), nilai isian dipertahankan saat galat. Peringatan lunak bila petani dengan nama +
nomor HP sama sudah dicatat pengguna itu.

## 4. Klaster bidang lahan

Prioritas (sumber klaster ditampilkan di samping lencana):
1. **Uji tanah** — bila KTK, KB, P₂O₅ HCl, K₂O HCl, dan C-organik lengkap: `statusKesuburan()` dari `src/assets/js/kesuburan.js`
   (impor relatif seperti `agro.js`) dengan kriteria `/data/kriteria-tanah.json` dan aturan `/data/status-kesuburan-ppt.json`;
   `klasterDariStatus()` → A/B/C. Sumber: "Uji tanah (PPT 1995): status <x>".
2. **Klaster provinsi komoditas** — bila komoditas utama termasuk `komoditas_situs` salah satu komoditas di `/data/potensi.json`
   (padi-sawah/padi-gogo → padi, bawang-merah, cabai-merah, cabai-rawit): `provinsi[<slug>].klaster[<komoditas>]`.
   Sumber: "Peta potensi <komoditas> <tahun>, Provinsi <nama>", ditambah keterangan dalam kurung bila potensi.json menandainya:
   "(produksi sangat kecil)", "(dekat batas kelas)", "(produktivitas <r>× nasional, tanpa angka ini Klaster <K>)" — dipisah titik koma.
   Tautan "Potensi <provinsi>" di kotak klaster petani menuju provinsi lahan yang menjadi sumber klaster.
3. **Kesuburan tanah provinsi** — `tinggi → A`, `sedang → B`, `rendah → C`. Sumber: "Kesuburan tanah provinsi (indikatif)".
4. Selain itu: tanpa klaster ("–").

Lencana: `A` hijau tua, `B` hijau sedang, `C` hijau muda (warna sama dengan peta, `SPEK-PETA-POTENSI` §4, termasuk mode gelap), selalu
disertai teks ("Klaster A — potensi tinggi"). Klaster petani = klaster lahan terluasnya.

## 5. Rute & halaman (`app/routes/petani.mjs`, daftarkan di `buatRouter()`)

| Metode | Alamat | Isi |
|---|---|---|
| GET | `/aplikasi/petani` | Ringkasan (jumlah petani, bidang, luas total ha; per klaster A/B/C/–) + daftar (nama, desa/kab, provinsi, pekerjaan, jumlah bidang, luas, tanaman utama, klaster). Saringan: cari nama, provinsi, kabupaten, komoditas, klaster, kepemilikan, status kepemilikan. Paginasi 25. Pengguna biasa hanya miliknya; admin semua (+ kolom pencatat) |
| GET/POST | `/aplikasi/petani/baru` | Formulir petani + lahan pertama |
| GET | `/aplikasi/petani/:id` | Detail petani + tabel lahan (luas, tanaman, kepemilikan, status, lokasi, klaster + sumber, status kesuburan bila ada) + peta lokasi kecil bila ada koordinat |
| GET/POST | `/aplikasi/petani/:id/ubah` | Ubah data petani |
| POST | `/aplikasi/petani/:id/hapus` | Hapus (konfirmasi; ikut menghapus lahannya) |
| GET/POST | `/aplikasi/petani/:id/lahan/baru` | Tambah bidang lahan |
| GET/POST | `/aplikasi/petani/:id/lahan/:lid/ubah` | Ubah bidang lahan |
| POST | `/aplikasi/petani/:id/lahan/:lid/hapus` | Hapus bidang lahan |
| GET | `/aplikasi/petani/ekspor.csv` | CSV satu baris per bidang lahan (petani tanpa lahan tetap satu baris) dengan saringan yang sama; kolom: id_petani, nama, alamat, desa, kecamatan, kabupaten, provinsi, nomor_hp, email, pekerjaan, kelompok_tani, lahan, luas_m2, luas_ha, jenis_lahan, jenis_tanaman, tanaman_lain, kepemilikan_lahan, status_kepemilikan, lat, lng, status_kesuburan, klaster, sumber_klaster, (admin: pencatat), dibuat, diperbarui. Pakai `app/lib/csv.mjs` (netralisasi formula). Catat audit `ekspor-petani` |
| GET | `/aplikasi/petani/peta` | Peta SVG provinsi (dari `/data/peta-provinsi.json`): pewarnaan jumlah petani per provinsi (rona hijau berurutan, kelas jumlah), titik bidang lahan berkoordinat berwarna klaster (penanda ≥ 8 px, cincin permukaan 2 px), legenda, tabel per provinsi × klaster. Pengguna biasa: miliknya; admin: semua |

Akses: rute petani `auth: 'wajib'`; data milik pengguna lain → **404** (pola `app/lib/milik.mjs`); admin boleh semua. Semua POST ber-CSRF.
Batas laju pembuatan (pola `batas-laju.mjs`, mis. 120 petani/jam/pengguna). Audit: `petani-buat`, `petani-ubah`, `petani-hapus`,
`lahan-petani-*`, `ekspor-petani` (tanpa isi data pribadi di log). Menu aplikasi (`tampilan.mjs`) tambah "Data Petani"; dasbor tampilkan
ringkasan & tautan. Halaman admin: kartu ringkasan pendataan.

## 6. Data situs yang dibaca (`app/lib/data-situs.mjs`)

Tambah `BerkasJson` untuk `wilayah.json`, `potensi.json`, `peta-provinsi.json`, `opt.json`, `status-kesuburan-ppt.json`
(format di SPEK-PETA-POTENSI §6 dan SPEK-OPT §3). Bila berkas belum ada: formulir tetap bisa dipakai (provinsi dari `app/lib/wilayah.mjs`,
kabupaten isian teks bebas), klaster "–". Fixture uji di `app/test/fixture/data/`.

## 7. Uji tanah & pengamatan OPT (integrasi)

- Tampilan hasil uji tanah (`routes/uji-tanah.mjs` / `lib/tafsir-tanah.mjs`): tambah baris **Status kesuburan (PPT 1995)** bila lengkap,
  atau keterangan parameter yang kurang.
- Formulir pengamatan OPT (`routes/catatan.mjs`): `<datalist>` nama OPT dari `/data/opt.json` yang `tanaman_inang`-nya memuat komoditas
  musim tanam itu (fallback semua); bila nama cocok persis, `jenis_opt` terisi otomatis dari `kategori` (JS progresif) dan disimpan sama
  seperti sebelumnya. Halaman detail menautkan nama yang cocok ke `/opt/<kategori>/<slug>/`.

## 8. Antarmuka & aksesibilitas

Mobile-first (dipakai di lapangan): satu kolom di ponsel, dua kolom ≥ 760 px; target sentuh ≥ 44 px; label `<label for>`;
`autocomplete="off"` pada nama, HP, email, dan alamat petani (data pihak ketiga yang diisi penyuluh/ketua kelompok: isi otomatis
peramban akan menyarankan data diri pencatat dan menyimpan data petani di perangkat bersama); `inputmode="tel"` / `decimal`;
judul tab (`<title>`) halaman detail tidak memuat nama petani (riwayat peramban); tanpa gaya/skrip sebaris (CSP) —
JS progresif di `src/assets/js/aplikasi.js` (penyaring kabupaten, tombol lokasi, isian bersyarat, datalist OPT, `jenis_opt` otomatis).

## 9. API publik — `GET /api/petani/ringkas` (`app/routes/api.mjs`)

Tanpa data pribadi; CORS `*`; tembolok 10 menit (`app.cacheApi`). Parameter opsional `?provinsi=<slug>`.
```json
{ "ok": true, "diperbarui": "2026-11-19T10:00:00.000Z", "ambang": 3,
  "nasional": { "petani": 128, "lahan": 140, "luas_ha": 96.4, "klaster": { "A": 51, "B": 40, "C": 22, "tanpa": 15 } },
  "provinsi": [ { "provinsi": "jawa-timur", "nama": "Jawa Timur", "petani": 34, "lahan": 37, "luas_ha": 21.7,
                  "klaster": { "A": 20, "B": 10, "C": null, "tanpa": null } } ] }
```
Setiap hitungan **< 3** diganti `null` (luas_ha ikut `null` bila jumlah petaninya < 3); provinsi dengan < 3 petani tidak dicantumkan.
`nasional` juga tunduk aturan yang sama. Klaster dihitung per petani (klaster lahan terluas).
**Supresi komplementer** (hasil reviu keamanan): angka yang tampil tidak boleh membuka angka kecil lewat pengurangan — gabungan
provinsi yang disembunyikan harus 0 atau ≥ 3 petani/bidang (bila tidak, provinsi tampil terkecil ikut disembunyikan, berulang);
klaster provinsi null semua bila ada sel 1–2; klaster nasional null bila ada sel 1–2 atau selisihnya terhadap provinsi yang tampil
1–2; bidang & luas nasional null bila ada provinsi tampil dengan 1–2 bidang. Rincian: `app/README.md` (bagian API ringkas);
uji penyerang linear di `app/test/petani.test.mjs` (`serangRingkas`).

## 10. Privasi & keamanan

- Perbarui `src/content/halaman/kebijakan-privasi.html`: bagian **Pendataan petani** — data yang dikumpulkan (kolom di atas), tujuan
  (pendataan, pemetaan potensi, pendampingan/penyuluhan), dasar (persetujuan petani), siapa yang bisa melihat (pencatat & admin;
  publik hanya agregat ≥ 3), penyimpanan (sampai dihapus; cadangan harian 14 hari), hak subjek data (akses, koreksi, hapus — lewat
  pencatat atau admin), tidak dijual/dibagikan ke pihak ketiga. Perbarui `meta.updated`.
- Data pribadi tidak pernah masuk log, URL, API publik, atau pesan galat. Telepon/email hanya tampil di halaman milik pencatat/admin.
- Batas panjang semua isian; tolak karakter kendali; angka diparse dengan `parseAngka` (koma desimal).

## 11. Uji wajib (`app/test/petani.test.mjs`, node:test)

Buat/ubah/hapus petani & lahan; validasi (nama kosong, HP/email salah, kabupaten bukan milik provinsi, persetujuan tidak dicentang,
koordinat di luar Indonesia, luas ≤ 0); IDOR (pengguna lain → 404 untuk lihat/ubah/hapus/lahan); admin melihat semua; CSRF/Origin;
ekspor CSV (netralisasi formula `=`, `+`, `-`, `@`, tab; hanya milik sendiri); klaster (uji tanah → A/B/C, fallback provinsi komoditas,
fallback kesuburan, tanpa data); API ringkas (sel < 3 jadi `null`, tanpa nama/HP/email di keluaran); migrasi v1 → v2 pada DB lama.
Semua uji lama tetap lulus: `node --no-warnings=ExperimentalWarning --test app/test/`.
