# Spesifikasi Aplikasi Pendataan Serum78

Aplikasi web untuk mencatat usaha tani: lahan, hasil uji tanah, musim tanam, kegiatan (pemupukan,
penyemprotan, biaya), pengamatan hama-penyakit, dan panen — dengan ringkasan produktivitas dan
analisis usaha tani otomatis, ekspor CSV/JSON, panel admin, serta agregat anonim untuk riset.
Pemilik: agen **aplikasi**. Bahasa antarmuka: Indonesia.

## Arsitektur & batasan
- Node.js ≥ 22.13 (server produksi: Node 22.23; lokal: Node 26). **Tanpa dependensi npm** — hanya
  modul bawaan (`node:http`, `node:sqlite` `DatabaseSync`, `node:crypto`, `node:fs`, `node:test`, …).
- Titik masuk `app/server.mjs`; mendengarkan `127.0.0.1:${PORT}` (bawaan 3078). Produksi: nginx
  meneruskan `/aplikasi` dan `/api/` ke sini, menambahkan `X-Real-IP` dan `X-Forwarded-Proto`
  (Cloudflare → nginx memakai HTTP; HTTPS diakhiri di Cloudflare). Berkas statis (`/assets/`,
  `/data/`) disajikan nginx; dalam mode dev (`NODE_ENV !== 'production'`) server boleh menyajikan
  `/assets/*` dan `/data/*` dari `public/` agar mudah diuji (atau pakai `node build/serve.mjs --app=…`).
- Struktur yang disarankan: `app/server.mjs`, `app/config.mjs`, `app/lib/{db,sesi,auth,csrf,html,
  validasi,router,csv,wilayah,data-situs,tafsir-tanah,ringkasan}.mjs`, `app/routes/*.mjs`,
  `app/cli.mjs`, `app/test/*.test.mjs`, `app/README.md`. Klien: `src/assets/js/aplikasi.js`
  (modul ES; otomatis dimuat cangkang). CSS tambahan opsional `src/assets/css/aplikasi.css`.
- Konfigurasi lewat env (`app/config.mjs`): `PORT`, `DB_PATH` (bawaan `<root>/storage/serum78.db`),
  `SESSION_SECRET` (bila kosong: baca/buat `storage/secret.key` 32 byte acak, mode 0600),
  `NODE_ENV`, `BASE_URL` (bawaan `https://serum78.com`), `REGISTRATION_OPEN` (bawaan `true`),
  `PUBLIC_DIR` (bawaan `<root>/public`). Aplikasi **hanya menulis** di `storage/`.
- Data situs: muat `public/data/komoditas.json`, `tanah.json`, `pupuk.json`, `kriteria-tanah.json`
  saat mulai dan muat ulang bila mtime berubah. Rumus: impor `../src/assets/js/agro.js`
  (`populasiPerM2`, `dosisKeKgHa`, `haraDariPupuk`, `koreksiKadarAir`, `parseAngka`, `fmt`, …).

## Cangkang HTML
`node build/build.mjs` menghasilkan `app/views/shell.html` (header, menu, footer situs). Ganti
token `%%TITLE%%`, `%%DESC%%`, `%%PATH%%` (escape!) dan `%%MAIN%%` (HTML hasil render). Baca ulang
bila berkas berubah. Untuk uji tanpa build, sediakan cangkang cadangan minimal.
Di dalam `%%MAIN%%`, gunakan tata letak:
```html
<div class="wrap app-layout">
  <nav class="app-nav" aria-label="Menu aplikasi"><ul>…<a aria-current="page">…</a>…</ul></nav>
  <div class="app-main"> breadcrumb, h1, .flash, isi </div>
</div>
```
Kelas tersedia di `app.css`: `app-layout app-nav app-main app-toolbar auth-box empty flash
flash-ok flash-error flash-warn form-grid span-all field hint error check form-actions btn
btn-secondary btn-ghost btn-danger btn-sm btn-row table-wrap data-table badge badge-* stat-grid
stat cards card box callout fact-grid kv pagination breadcrumb chips chip` (lihat `src/assets/css/app.css`).

## Keamanan (wajib)
1. **Template HTML yang aman**: helper tagged template `html\`…\`` yang meng-escape setiap
   interpolasi kecuali dibungkus `raw()`. Tidak ada penyisipan string pengguna tanpa escape.
2. **Kata sandi**: `crypto.scrypt` (N=16384, r=8, p=1, keylen 64, garam acak 16 byte); format
   `scrypt$16384$8$1$<garam b64>$<hash b64>`; bandingkan dengan `timingSafeEqual`. Minimal 8 karakter.
3. **Sesi**: id acak 32 byte (base64url) di cookie `s78_sesi` — `HttpOnly; SameSite=Lax; Path=/;`
   `Secure` bila `X-Forwarded-Proto: https`. Simpan **SHA-256 dari id** di tabel `sesi` (bukan id
   mentah). Kedaluwarsa 30 hari, diperpanjang paling sering sekali sehari. Ganti id sesi saat masuk.
   Keluar = hapus baris sesi + kosongkan cookie.
4. **CSRF**: token per sesi (kolom `sesi.csrf`) di setiap form POST (`<input type="hidden"
   name="_csrf">`). Form tamu (masuk/daftar) memakai cookie `s78_csrf` acak + field yang sama
   (double submit). Selain token, tolak POST bila header `Origin` ada dan host-nya tidak sama dengan
   host permintaan / `BASE_URL`.
5. **Otorisasi**: setiap akses objek diperiksa kepemilikan berantai sampai `pengguna_id` (lahan →
   uji_tanah/musim → kegiatan/opt/panen). Objek milik orang lain → **404** (bukan 403). Admin boleh
   melihat semua lewat rute `/aplikasi/admin/…` saja.
6. **Validasi server** untuk semua field (tipe, rentang, panjang maks., enum, tanggal `YYYY-MM-DD`
   valid). Angka menerima format Indonesia (`parseAngka`). Tampilkan galat per field dan isi ulang form.
7. **Batas**: badan permintaan ≤ 100 KB (413 bila lebih); hanya `application/x-www-form-urlencoded`
   untuk form. Batas laju: masuk gagal ≤ 5 per 15 menit per (IP+email) dan ≤ 30 per 15 menit per
   IP; daftar ≤ 5 per jam per IP; ganti sandi ≤ 10 per jam per pengguna. Honeypot field `website`
   pada form daftar.
8. **Header** setiap respons aplikasi: `Content-Security-Policy: default-src 'self'; img-src 'self'
   data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none';
   base-uri 'self'; form-action 'self'; frame-ancestors 'self'`, `X-Content-Type-Options: nosniff`,
   `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`,
   `Cache-Control: no-store` untuk halaman yang memerlukan login.
9. Galat 404/500 ramah di dalam cangkang; tanpa jejak tumpukan di produksi; log ke stdout tanpa
   kata sandi/token. Pola PRG (POST → redirect → GET) dengan pesan flash (disimpan di sesi/cookie
   bertanda tangan HMAC).
10. IP klien: `X-Real-IP` hanya dipercaya bila koneksi datang dari 127.0.0.1/::1.

## Basis data (SQLite, `node:sqlite`)
`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;` Migrasi berversi
dengan `PRAGMA user_version`. Waktu disimpan ISO 8601 UTC (`dibuat`, `diperbarui`).

| Tabel | Kolom penting |
|---|---|
| `pengguna` | id, email (unik, NOCASE), nama, hash_sandi, peran (`pengguna`/`admin`), profesi (petani, pekebun, penyuluh, peneliti, mahasiswa, rimbawan, lainnya), instansi, provinsi, kabupaten, telepon, aktif, dibuat, diperbarui, terakhir_masuk |
| `sesi` | id_hash (PK), pengguna_id, csrf, dibuat, kedaluwarsa, ip, ua |
| `lahan` | id, pengguna_id, nama, luas_m2 (>0), jenis_lahan (sawah-irigasi, sawah-tadah-hujan, lahan-kering, rawa-pasang-surut, gambut, pekarangan, kebun, hutan-rakyat, lainnya), jenis_tanah (slug `tanah.json` atau teks), kepemilikan (milik, sewa, bagi-hasil, garapan), ketinggian_mdpl, lat, lng, desa, kecamatan, kabupaten, provinsi, sumber_air, catatan |
| `uji_tanah` | id, lahan_id, tanggal, metode (lab, puts, putk, ph-meter, lainnya), laboratorium, kolom parameter **dengan id persis sama seperti `kriteria-tanah.json`**: ph_h2o, c_organik, n_total, cn, p2o5_hcl, p2o5_bray, p2o5_olsen, k2o_hcl, ktk, k_dd, ca_dd, mg_dd, na_dd, kb, kej_al, dhl; tekstur, pasir, debu, liat, catatan |
| `musim_tanam` | id, lahan_id, komoditas (slug atau `lainnya`), komoditas_label, varietas, musim, tanggal_semai, tanggal_tanam, tanggal_panen_rencana, luas_tanam_m2 (>0), pola_tanam (id pola atau teks), jarak_tanam, jumlah_bibit, sumber_benih, status (rencana, berjalan, selesai, gagal), bagikan_riset (0/1), catatan |
| `kegiatan` | id, musim_id, tanggal, jenis (olah-tanah, persemaian, tanam, penyulaman, pemupukan, penyemprotan, penyiangan, pengairan, pengamatan, panen, pascapanen, lainnya), uraian, bahan, jumlah, satuan, biaya_rp (≥0), tenaga_kerja_hok, catatan |
| `pengamatan_opt` | id, musim_id, tanggal, jenis_opt (hama, penyakit, gulma, lainnya), nama_opt, intensitas_persen (0–100), luas_serangan_m2, tindakan, catatan |
| `panen` | id, musim_id, tanggal, luas_panen_m2 (>0), hasil_kg (≥0), bentuk_hasil (GKP, GKG, pipilan kering, segar, TBS, biji kering, lainnya), kadar_air_persen, ubinan_luas_m2, ubinan_kg, harga_per_kg, terjual_kg, pembeli, catatan |
| `batas_laju` | kunci, waktu (untuk pembatasan laju) |
| `log_audit` | id, pengguna_id, aksi, objek, objek_id, waktu, ip |

Indeks pada semua kolom kunci asing, `sesi.pengguna_id`, `batas_laju.kunci`. `ON DELETE CASCADE`
dari pengguna sampai panen. Tutup koneksi dengan rapi saat SIGTERM.

## Rute
Semua di bawah `/aplikasi/` (dengan dan tanpa garis miring akhir untuk `/aplikasi`).

| Rute | Fungsi |
|---|---|
| `GET /aplikasi/` | Tamu: halaman pengantar (fitur, tombol Daftar/Masuk). Masuk: **dasbor** (jumlah lahan, total luas ha, musim berjalan, panen terakhir, kegiatan terbaru, tombol cepat, grafik produktivitas musim selesai — SVG). |
| `GET/POST /aplikasi/daftar` | Nama, email, sandi + ulangi, profesi, provinsi (38 provinsi), centang setuju `/syarat-penggunaan/` & `/kebijakan-privasi/`. Tolak bila `REGISTRATION_OPEN=false`. |
| `GET/POST /aplikasi/masuk`, `POST /aplikasi/keluar` | Masuk/keluar. Parameter `?lanjut=` hanya jalur internal `/aplikasi/…`. |
| `GET/POST /aplikasi/akun`, `POST /aplikasi/akun/sandi`, `GET/POST /aplikasi/akun/hapus` | Profil, ganti sandi (butuh sandi lama), hapus akun + semua data (konfirmasi sandi). |
| `GET /aplikasi/lahan`, `/lahan/baru`, `/lahan/:id`, `/lahan/:id/ubah`, `/lahan/:id/hapus` | CRUD lahan. Detail: info, peta tautan (OpenStreetMap/Google Maps dari lat/lng — tautan biasa, bukan iframe), daftar uji tanah & musim. Tombol "Ambil lokasi GPS" (Geolocation API di `aplikasi.js`). |
| `/aplikasi/lahan/:id/uji-tanah/baru`, `/uji-tanah/:id`, `/ubah`, `/hapus` | CRUD uji tanah. Detail menampilkan **tafsir otomatis** tiap parameter memakai `kriteria-tanah.json` (kelas + lencana warna) dan saran singkat bertaut ke ensiklopedia (pH < 5,5 → `/tanah/ph-tanah-dan-pengapuran/`; C-organik rendah → `/tanah/bahan-organik-tanah/`; P/K rendah → `/hara/fosfor/` / `/hara/kalium/`; dsb.). |
| `GET /aplikasi/musim` (+ filter status/komoditas), `/lahan/:id/musim/baru`, `/musim/:id`, `/ubah`, `/hapus` | CRUD musim tanam. Form: pilih komoditas dari `komoditas.json` (+ "Lainnya"), pola tanam dari data komoditas. Detail: **Rencana kebutuhan** (dari data komoditas & luas tanam: titik tanam, bibit, benih, pupuk per jenis kg), **Realisasi** (daftar kegiatan, OPT, panen), **Analisis usaha tani**: total biaya, total HOK, produksi (kg), produktivitas (t/ha = kg ÷ m² × 10), setara GKG 14% bila bentuk GKP & kadar air diisi, produktivitas ubinan, penerimaan, keuntungan, R/C, BEP harga (Rp/kg), BEP produksi (kg). |
| `/aplikasi/musim/:id/kegiatan/baru`, `/kegiatan/:id/ubah`, `/kegiatan/:id/hapus` | CRUD kegiatan. |
| `/aplikasi/musim/:id/opt/baru`, `/opt/:id/ubah`, `/opt/:id/hapus` | CRUD pengamatan OPT. |
| `/aplikasi/musim/:id/panen/baru`, `/panen/:id/ubah`, `/panen/:id/hapus` | CRUD panen. |
| `GET /aplikasi/laporan` | Ringkasan semua musim: per komoditas (jumlah musim, rata-rata t/ha, biaya/kg, keuntungan), grafik SVG, tautan ekspor. |
| `GET /aplikasi/ekspor/<tabel>.csv`, `GET /aplikasi/ekspor/semua.json` | Ekspor data milik pengguna (CSV UTF-8 BOM, `;` & desimal koma bila `?excel=1`). |
| `GET /aplikasi/bantuan` | Panduan memakai aplikasi. |
| `GET /aplikasi/admin` … | Hanya admin: statistik, daftar pengguna (cari, halaman), aktif/nonaktif, ubah peran, reset sandi (sandi sementara ditampilkan sekali), ekspor semua tabel. |
| `GET /api/statistik/ringkas` | JSON publik (CORS `*`, GET): agregat **anonim** dari musim `bagikan_riset=1` yang punya panen: per komoditas, dan per komoditas+provinsi, hanya kelompok dengan **n ≥ 3** musim: `{ diperbarui, total, produktivitas: [{ komoditas, provinsi, n, rata_t_ha, median_t_ha }] }`. Cache 10 menit. Tidak ada nama, email, koordinat, atau id. |
| `GET /api/kesehatan` | `{ ok: true, versi }`. |

Hapus selalu lewat halaman konfirmasi GET → form POST (berfungsi tanpa JavaScript).

## Antarmuka
- Mobile-first: target sentuh ≥ 44 px, satu kolom di ponsel, `form-grid` di layar lebar.
- Tanggal input `type="date"`; tampilan "19 Nov 2026". Angka & rupiah format id-ID.
- Status kosong (`.empty`) dengan ajakan bertindak ("Tambah lahan pertama Anda").
- Remah roti di setiap halaman aplikasi. Tautan bantu ke ensiklopedia (komoditas, tanah, pupuk).
- `aplikasi.js`: tombol lokasi GPS, pratinjau kebutuhan saat memilih komoditas/pola/luas (pakai
  `agro.js`), konfirmasi tambahan opsional. Semua fitur inti tetap jalan tanpa JavaScript.

## CLI (`app/cli.mjs`)
`buat-admin --email <e> --nama <n>` (buat atau naikkan peran; cetak sandi acak sekali),
`reset-sandi --email <e>`, `daftar-pengguna`, `cadangkan --ke <berkas.db>` (`VACUUM INTO`),
`migrasi`. Keluar dengan kode ≠ 0 bila gagal.

## Uji (`node --test app/test/`)
Jalankan server pada port acak dengan DB sementara (direktori temp). Minimal mencakup: daftar,
masuk, keluar; sandi salah; batas laju; CSRF hilang/salah → 403; Origin asing → 403; **IDOR**
(pengguna B tidak dapat membaca/mengubah/menghapus lahan, uji tanah, musim, kegiatan, OPT, panen
milik A → 404); validasi field; perhitungan ringkasan musim (produktivitas, R/C, BEP) dengan angka
yang diketahui; tafsir uji tanah; ekspor CSV hanya data sendiri; agregat API patuh n ≥ 3 dan tidak
membocorkan identitas; rute admin ditolak untuk non-admin; hapus akun menghapus semua data turunan;
XSS: nama lahan `<script>` tampil ter-escape.

## Dokumentasi
`app/README.md`: cara menjalankan lokal (`node build/build.mjs && node --no-warnings=ExperimentalWarning app/server.mjs`),
variabel env, CLI, struktur, catatan keamanan, cadangan.
