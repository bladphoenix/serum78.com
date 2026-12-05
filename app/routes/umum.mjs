// Halaman pengantar (tamu), dasbor (pengguna masuk), dan bantuan.
import { html, angka, rupiah, tglPendek, potong } from '../lib/html.mjs';
import { ikon, kosong, kotakStat, lencana } from '../lib/tampilan.mjs';
import { label, JENIS_KEGIATAN, STATUS_MUSIM, WARNA_STATUS } from '../lib/opsi.mjs';
import { grafikBatang } from '../lib/grafik.mjs';
import { tHa } from '../lib/ringkasan.mjs';
import { muatPetani, ringkasan as ringkasanPetani, lencanaKlaster } from '../lib/petani.mjs';

/** Kotak ringkas pendataan petani di dasbor (petani yang dicatat pengguna ini). */
function kotakPetani(c) {
  const r = ringkasanPetani(muatPetani(c.db, c.data, { uid: c.pengguna.id }));
  const tombol = html`<div class="btn-row"><a class="btn btn-sm" href="/aplikasi/petani/baru">${ikon('petani')}Daftarkan petani</a>${r.petani ? html`<a class="btn btn-sm btn-secondary" href="/aplikasi/petani">Data petani</a><a class="btn btn-sm btn-ghost" href="/aplikasi/petani/peta">${ikon('peta')}Peta</a>` : ''}</div>`;
  if (!r.petani) {
    return html`<section class="box kotak-petani" aria-labelledby="h-petani"><h2 id="h-petani" class="h-kecil">Pendataan petani</h2>
<p class="muted">Belum ada petani yang Anda data. Catat petani beserta lahannya — klaster potensi A/B/C dihitung otomatis.</p>${tombol}</section>`;
  }
  return html`<section class="box kotak-petani" aria-labelledby="h-petani"><h2 id="h-petani" class="h-kecil">Pendataan petani</h2>
<p><strong>${angka(r.petani, 0)}</strong> petani · <strong>${angka(r.lahan, 0)}</strong> bidang lahan · <strong>${angka(r.luasM2 / 10000, 2)}</strong> ha</p>
<ul class="klaster-ringkas">${['A', 'B', 'C'].map((k) => html`<li>${lencanaKlaster(k, { pendek: true })}<strong>${angka(r.klaster[k], 0)}</strong></li>`)}<li><span class="klaster k-na"><span class="klaster-sampel" aria-hidden="true"></span>Tanpa klaster</span><strong>${angka(r.klaster.tanpa, 0)}</strong></li></ul>
${tombol}</section>`;
}

function pengantar(c) {
  const fitur = [
    ['luas', 'Lahan & lokasi', 'Catat luas (m², ha, bata, tumbak…), jenis lahan, jenis tanah, sumber air, dan titik GPS lahan.'],
    ['tanah', 'Uji tanah + tafsir otomatis', 'Masukkan hasil lab/PUTS: pH, C-organik, N, P, K, KTK… langsung dinilai rendah–tinggi beserta sarannya.'],
    ['kalender', 'Musim tanam', 'Pilih komoditas dan pola tanam — kebutuhan bibit, benih, dan pupuk dihitung untuk luas tanam Anda.'],
    ['pupuk', 'Kegiatan & biaya', 'Olah tanah, tanam, pemupukan, penyemprotan, pengairan: tanggal, bahan, jumlah, biaya, dan HOK.'],
    ['hama', 'Hama & penyakit', 'Catat serangan OPT, intensitas, luas serangan, dan tindakan pengendalian.'],
    ['panen', 'Panen & analisis usaha tani', 'Produktivitas (t/ha), setara GKG, ubinan, penerimaan, keuntungan, R/C, dan titik impas otomatis.'],
    ['petani', 'Pendataan petani & klaster lahan', 'Untuk penyuluh dan kelompok tani: data petani, lahan, kepemilikan, dan klaster potensi A/B/C tiap bidang — lengkap dengan peta dan ekspor CSV.']
  ];
  const isi = html`<div class="app-hero">
<p class="lead">Catatan usaha tani dari tanah sampai panen — rapi, bisa dipakai dari ponsel di lapangan, dan dihitung otomatis.</p>
<div class="btn-row"><a class="btn" href="/aplikasi/daftar">${ikon('cek')}Daftar gratis</a><a class="btn btn-secondary" href="/aplikasi/masuk">${ikon('pengguna')}Masuk</a><a class="btn btn-ghost" href="/aplikasi/bantuan">Cara memakai</a></div>
</div>
<h2>Apa yang bisa dicatat?</h2>
<div class="cards">${fitur.map(([ik, j, t]) => html`<div class="card"><div class="card-top"><span class="ico-box">${ikon(ik, '')}</span><h3>${j}</h3></div><p>${t}</p></div>`)}</div>
<h2>Alurnya sederhana</h2>
<ol class="steps">
<li><h3>Tambah lahan</h3><p>Isi nama dan luas lahan. Lokasi bisa diambil dari GPS ponsel.</p></li>
<li><h3>Catat uji tanah</h3><p>Hasil lab atau PUTS/PUTK langsung ditafsirkan memakai kriteria Balai Penelitian Tanah.</p></li>
<li><h3>Buat musim tanam</h3><p>Pilih komoditas dan pola tanam; aplikasi menghitung jumlah titik tanam, bibit, benih, dan pupuk.</p></li>
<li><h3>Catat kegiatan, OPT, dan panen</h3><p>Biaya dan hasil terkumpul menjadi analisis usaha tani: produktivitas, keuntungan, R/C, dan BEP.</p></li>
</ol>
<div class="callout tip"><p class="callout-title">${ikon('info')}Data Anda milik Anda</p><p>Catatan Anda tidak dapat dilihat pengguna lain; pengelola Serum78 (admin) hanya mengaksesnya untuk mengelola akun, pemeliharaan, dan cadangan. Anda dapat mengekspor semuanya (CSV/JSON) atau menghapus akun kapan saja. Bila Anda mencentang <em>bagikan untuk riset</em> pada musim tanam, yang dibagikan hanya ringkasan produktivitas tanpa nama, email, atau koordinat — dan baru ditampilkan bila sekelompok sudah berisi minimal 3 musim dari 3 pengguna berbeda.</p></div>
<p>Butuh panduan budidaya? Buka <a href="/pangan/">tanaman pangan</a>, <a href="/tanah/">tanah</a>, <a href="/pupuk/">pupuk</a>, atau <a href="/kalkulator/">kalkulator pertanian</a>.</p>`;
  c.halaman({
    judul: 'Aplikasi Pendataan Usaha Tani',
    deskripsi: 'Aplikasi gratis untuk mencatat lahan, uji tanah, musim tanam, pupuk, hama, dan panen dengan analisis usaha tani otomatis.',
    aktif: 'pengantar',
    remahRoti: [{ nama: 'Beranda', url: '/' }, { nama: 'Aplikasi' }],
    isi
  });
}

function dasbor(c) {
  const uid = c.pengguna.id;
  const db = c.db;
  const ringkas = db.get('SELECT COUNT(*) AS n, COALESCE(SUM(luas_m2), 0) AS luas FROM lahan WHERE pengguna_id = ?', uid);
  const musimStat = db.get(`SELECT COUNT(*) AS total, SUM(CASE WHEN m.status = 'berjalan' THEN 1 ELSE 0 END) AS berjalan
    FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?`, uid);
  const panenAkhir = db.get(`SELECT p.tanggal, p.hasil_kg, p.bentuk_hasil, m.id AS musim_id, m.komoditas_label
    FROM panen p JOIN musim_tanam m ON m.id = p.musim_id JOIN lahan l ON l.id = m.lahan_id
    WHERE l.pengguna_id = ? ORDER BY p.tanggal DESC, p.id DESC LIMIT 1`, uid);
  const berjalan = db.all(`SELECT m.id, m.komoditas_label, m.musim, m.tanggal_tanam, m.status, l.nama AS lahan_nama
    FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? AND m.status IN ('berjalan', 'rencana')
    ORDER BY CASE m.status WHEN 'berjalan' THEN 0 ELSE 1 END, COALESCE(m.tanggal_tanam, m.tanggal_semai, m.dibuat) DESC LIMIT 5`, uid);
  const kegiatan = db.all(`SELECT k.id, k.tanggal, k.jenis, k.uraian, k.bahan, k.biaya_rp, m.id AS musim_id, m.komoditas_label, l.nama AS lahan_nama
    FROM kegiatan k JOIN musim_tanam m ON m.id = k.musim_id JOIN lahan l ON l.id = m.lahan_id
    WHERE l.pengguna_id = ? ORDER BY k.tanggal DESC, k.id DESC LIMIT 6`, uid);
  const selesai = db.all(`SELECT m.id, m.komoditas_label, m.musim, m.luas_tanam_m2, SUM(p.hasil_kg) AS kg, SUM(p.luas_panen_m2) AS luas_panen, MAX(p.tanggal) AS akhir
    FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id JOIN panen p ON p.musim_id = m.id
    WHERE l.pengguna_id = ? AND m.status = 'selesai' GROUP BY m.id ORDER BY akhir DESC LIMIT 8`, uid);

  if (!ringkas.n) {
    return c.halaman({
      judul: 'Dasbor', aktif: 'dasbor', remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Dasbor' }],
      isi: html`${kosong('Belum ada lahan. Tambah lahan pertama Anda untuk mulai mencatat uji tanah, musim tanam, dan panen.', html`<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan pertama Anda</a><a class="btn btn-secondary" href="/aplikasi/bantuan">Baca panduan</a>`)}
${kotakPetani(c)}`
    });
  }

  const musimAktif = berjalan.find((m) => m.status === 'berjalan') || berjalan[0];
  const statGrid = html`<div class="stat-grid">
${kotakStat({ nilai: angka(ringkas.n, 0), satuan: 'lahan', label: 'terdaftar' })}
${kotakStat({ nilai: angka(ringkas.luas / 10000, ringkas.luas >= 100000 ? 1 : 2), satuan: 'ha', label: `total luas (${angka(ringkas.luas, 0)} m²)`, warna: 'soil' })}
${kotakStat({ nilai: angka(musimStat.berjalan || 0, 0), satuan: 'musim', label: `sedang berjalan dari ${angka(musimStat.total || 0, 0)} musim`, warna: 'gold' })}
${kotakStat({ nilai: panenAkhir ? tglPendek(panenAkhir.tanggal) : '–', satuan: panenAkhir ? `${angka(panenAkhir.hasil_kg)} kg ${panenAkhir.bentuk_hasil}` : '', label: panenAkhir ? `panen terakhir · ${panenAkhir.komoditas_label}` : 'belum ada catatan panen', warna: 'info' })}
</div>`;

  const cepat = html`<div class="btn-row aksi-cepat">
<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan</a>
<a class="btn btn-secondary" href="/aplikasi/musim/baru">${ikon('kalender')}Musim tanam baru</a>
${musimAktif ? html`<a class="btn btn-secondary" href="/aplikasi/musim/${musimAktif.id}/kegiatan/baru">${ikon('pupuk')}Catat kegiatan</a><a class="btn btn-secondary" href="/aplikasi/musim/${musimAktif.id}/panen/baru">${ikon('panen')}Catat panen</a>` : ''}
</div>`;

  const daftarMusim = berjalan.length
    ? html`<ul class="daftar-ringkas">${berjalan.map((m) => html`<li><span class="utama"><a href="/aplikasi/musim/${m.id}">${m.komoditas_label}${m.musim ? ` · ${m.musim}` : ''}</a><span class="sub">${m.lahan_nama}${m.tanggal_tanam ? ` · tanam ${tglPendek(m.tanggal_tanam)}` : ''}</span></span><span class="kanan">${lencana(label(STATUS_MUSIM, m.status), WARNA_STATUS[m.status])}</span></li>`)}</ul>`
    : html`<p class="muted">Belum ada musim tanam yang berjalan. <a href="/aplikasi/musim/baru">Buat musim tanam</a>.</p>`;

  const daftarKegiatan = kegiatan.length
    ? html`<ul class="daftar-ringkas">${kegiatan.map((k) => html`<li><span class="utama"><strong>${label(JENIS_KEGIATAN, k.jenis)}</strong><span class="sub">${tglPendek(k.tanggal)} · <a href="/aplikasi/musim/${k.musim_id}#kegiatan">${k.komoditas_label}</a>${k.uraian || k.bahan ? ` — ${potong(k.uraian || k.bahan, 60)}` : ''}</span></span><span class="kanan">${k.biaya_rp ? rupiah(k.biaya_rp) : '–'}</span></li>`)}</ul>`
    : html`<p class="muted">Belum ada kegiatan tercatat.</p>`;

  const grafik = selesai.length
    ? grafikBatang(selesai.slice().reverse().map((m) => {
      const lp = Math.min(m.luas_panen, m.luas_tanam_m2);
      return { label: `${m.komoditas_label}${m.musim ? ' · ' + m.musim : ''}`, nilai: tHa(m.kg, lp), keterangan: tglPendek(m.akhir) };
    }), { judul: 'Produktivitas musim selesai', satuan: 't/ha', desimal: 2 })
    : html`<p class="muted">Grafik produktivitas muncul setelah ada musim berstatus <em>selesai</em> yang memiliki catatan panen.</p>`;

  c.halaman({
    judul: `Dasbor`,
    aktif: 'dasbor',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Dasbor' }],
    isi: html`<p class="muted">Halo, ${c.pengguna.nama}. Ringkasan usaha tani Anda:</p>
${statGrid}
${cepat}
<div class="cols-2">
<section class="box" aria-labelledby="h-musim"><h2 id="h-musim" class="h-kecil">Musim tanam aktif</h2>${daftarMusim}<p class="small"><a href="/aplikasi/musim">Semua musim tanam ${ikon('panah')}</a></p></section>
<section class="box" aria-labelledby="h-kegiatan"><h2 id="h-kegiatan" class="h-kecil">Kegiatan terbaru</h2>${daftarKegiatan}</section>
</div>
${kotakPetani(c)}
<section aria-labelledby="h-grafik"><h2 id="h-grafik">Produktivitas</h2>${grafik}<p class="small"><a href="/aplikasi/laporan">Lihat laporan lengkap ${ikon('panah')}</a></p></section>`
  });
}

function beranda(c) {
  return c.pengguna ? dasbor(c) : pengantar(c);
}

function bantuan(c) {
  const isi = html`<div class="prose">
<p class="lead">Panduan singkat memakai aplikasi pendataan Serum78, rumus yang dipakai, dan cara menjaga data Anda.</p>
<h2 id="alur">Alur pencatatan</h2>
<ol class="steps">
<li><h3>Lahan</h3><p>Menu <strong>Lahan → Tambah lahan</strong>. Luas boleh diisi dalam m², are, hektare, atau satuan lokal (bata, tumbak, ru, bau, rante) — aplikasi menyimpannya dalam m². Tombol <em>Ambil lokasi GPS</em> mengisi koordinat dari ponsel (izinkan akses lokasi).</p></li>
<li><h3>Uji tanah</h3><p>Di halaman lahan pilih <strong>Tambah uji tanah</strong>. Isi parameter yang ada di lembar hasil lab/PUTS saja; yang kosong dilewati. Setiap nilai dinilai otomatis (sangat rendah–sangat tinggi) memakai <a href="/tanah/membaca-hasil-uji-tanah/">kriteria penilaian hasil uji tanah</a>.</p></li>
<li><h3>Musim tanam</h3><p>Di halaman lahan pilih <strong>Musim tanam baru</strong>, lalu pilih komoditas, pola tanam, dan luas tanam. Bagian <em>Rencana kebutuhan</em> menghitung titik tanam, bibit, benih, dan pupuk anjuran untuk luas tersebut.</p></li>
<li><h3>Kegiatan, OPT, dan panen</h3><p>Dari halaman musim, catat setiap kegiatan beserta biaya dan tenaga kerja (HOK), pengamatan hama/penyakit, dan hasil panen. Ringkasan analisis usaha tani dihitung ulang setiap kali data bertambah.</p></li>
<li><h3>Laporan & ekspor</h3><p>Menu <strong>Laporan</strong> merangkum semua musim per komoditas. Menu <strong>Ekspor data</strong> mengunduh data Anda sebagai CSV (bisa dibuka di Excel) atau JSON.</p></li>
</ol>
<h2 id="rumus">Rumus yang dipakai</h2>
<dl>
<dt>Produktivitas (t/ha)</dt><dd>Hasil panen (kg) ÷ luas panen (m²) × 10. Luas panen = jumlah luas semua catatan panen, paling besar sama dengan luas tanam (tanaman yang dipetik berkali-kali di petak yang sama tidak dihitung berulang).</dd>
<dt>Setara GKG 14%</dt><dd>Untuk gabah kering panen (GKP) yang kadar airnya diisi: bobot × (100 − kadar air) ÷ (100 − 14).</dd>
<dt>Produktivitas ubinan</dt><dd>Bobot ubinan (kg) ÷ luas ubinan (m²) × 10. Ubinan baku padi 2,5 × 2,5 m = 6,25 m². Lihat <a href="/riset/ubinan/">prosedur ubinan</a>.</dd>
<dt>Penerimaan</dt><dd>Σ hasil (kg) × harga per kg pada catatan panen yang harganya diisi.</dd>
<dt>Keuntungan</dt><dd>Penerimaan − total biaya kegiatan.</dd>
<dt>R/C</dt><dd>Penerimaan ÷ total biaya. Lebih dari 1 berarti usaha tani menguntungkan.</dd>
<dt>BEP harga (Rp/kg)</dt><dd>Total biaya ÷ produksi — harga jual minimum agar tidak rugi (sama dengan biaya per kg).</dd>
<dt>BEP produksi (kg)</dt><dd>Total biaya ÷ harga rata-rata — produksi minimum agar tidak rugi.</dd>
</dl>
<p>Penjelasan lengkap ada di <a href="/budidaya/analisis-usaha-tani/">analisis usaha tani</a>. Untuk menghitung tanpa menyimpan data, pakai <a href="/kalkulator/">kalkulator pertanian</a>.</p>
<h2 id="petani">Pendataan petani &amp; klaster lahan</h2>
<p>Menu <strong>Data Petani</strong> dipakai penyuluh, ketua kelompok tani, peneliti, atau petani sendiri untuk mencatat banyak petani: nama, alamat, nomor HP, email, pekerjaan, serta setiap bidang lahannya (luas, jenis tanaman, kepemilikan lahan, status kepemilikan, lokasi, dan bila ada hasil uji tanah). Catat hanya petani yang sudah memberi persetujuan.</p>
<p>Setiap bidang lahan diberi <strong>Klaster A (potensi tinggi)</strong>, <strong>B (sedang)</strong>, atau <strong>C (rendah)</strong> dengan urutan prioritas:</p>
<ol>
<li><strong>Uji tanah</strong> — bila KTK, kejenuhan basa, P₂O₅ HCl 25%, K₂O HCl 25%, dan C-organik lengkap: status kesuburan tanah metode Pusat Penelitian Tanah (1995); sangat tinggi/tinggi = A, sedang = B, rendah/sangat rendah = C.</li>
<li><strong>Peta potensi provinsi</strong> — bila tanaman utamanya padi, bawang merah, cabai besar, atau cabai rawit: klaster provinsi untuk komoditas itu (<a href="/peta-potensi/">peta potensi</a>).</li>
<li><strong>Kesuburan tanah provinsi</strong> (indikatif) — tinggi = A, sedang = B, rendah = C.</li>
</ol>
<p>Klaster petani mengikuti lahan terluasnya. Klaster dihitung ulang setiap kali data peta atau statistik diperbarui. Data petani hanya dapat dilihat pencatatnya dan admin; publik hanya melihat jumlah per provinsi dan klaster (hanya bila minimal 3 petani).</p>
<h2 id="angka">Menulis angka</h2>
<p>Gunakan koma untuk desimal dan titik untuk ribuan, misalnya <code>1.250,5</code> atau <code>0,25</code>. Rupiah boleh ditulis <code>Rp1.500.000</code>. Koordinat GPS memakai titik desimal, misalnya <code>-7.250445</code>.</p>
<h2 id="privasi">Privasi & berbagi data riset</h2>
<ul>
<li>Data Anda tidak dapat dilihat pengguna lain. Admin Serum78 mengelola akun (aktif/nonaktif, atur ulang sandi) dan, untuk pemeliharaan serta cadangan, dapat mengakses data yang tersimpan di server.</li>
<li>Centang <em>Bagikan untuk riset</em> pada musim tanam bila Anda bersedia ringkasan produktivitasnya ikut dihitung dalam <a href="/data/#data-pengguna">agregat anonim</a>. Yang dibagikan hanya komoditas, provinsi, dan produktivitas — tanpa nama, email, koordinat, atau nama lahan — dan hanya ditampilkan untuk kelompok dengan minimal 3 musim dari 3 pengguna berbeda. Komoditas yang Anda tulis sendiri (“Lainnya”) tidak pernah dibagikan.</li>
<li>Anda dapat mengekspor semua data dan menghapus akun beserta seluruh datanya dari menu <strong>Akun</strong>.</li>
</ul>
<h2 id="keamanan">Tips keamanan</h2>
<ul>
<li>Gunakan sandi minimal 8 karakter yang tidak dipakai di situs lain.</li>
<li>Selalu tekan <strong>Keluar</strong> bila memakai ponsel atau komputer bersama.</li>
<li>Setelah 5 kali salah sandi, percobaan masuk ditahan 15 menit.</li>
</ul>
</div>`;
  c.halaman({
    judul: 'Bantuan aplikasi',
    deskripsi: 'Panduan memakai aplikasi pendataan usaha tani Serum78: alur pencatatan, rumus analisis usaha tani, dan privasi data.',
    aktif: 'bantuan',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Bantuan' }],
    isi
  });
}

export function daftarkan(r) {
  r.get('/aplikasi', beranda, { auth: 'bebas' });
  r.get('/aplikasi/bantuan', bantuan, { auth: 'bebas' });
}
