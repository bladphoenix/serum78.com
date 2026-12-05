// Daftar pilihan (enum) beserta label tampilan. Nilai = yang disimpan di basis data.

const daftar = (pasangan) => pasangan.map(([nilai, label]) => ({ nilai, label }));

export const PROFESI = daftar([
  ['petani', 'Petani'], ['pekebun', 'Pekebun'], ['penyuluh', 'Penyuluh pertanian'], ['peneliti', 'Peneliti'],
  ['mahasiswa', 'Mahasiswa'], ['rimbawan', 'Rimbawan / pengelola hutan'], ['lainnya', 'Lainnya']
]);

export const PERAN = daftar([['pengguna', 'Pengguna'], ['admin', 'Admin']]);

export const JENIS_LAHAN = daftar([
  ['sawah-irigasi', 'Sawah irigasi'], ['sawah-tadah-hujan', 'Sawah tadah hujan'], ['lahan-kering', 'Lahan kering (tegalan/ladang)'],
  ['rawa-pasang-surut', 'Rawa pasang surut / lebak'], ['gambut', 'Lahan gambut'], ['pekarangan', 'Pekarangan'],
  ['kebun', 'Kebun'], ['hutan-rakyat', 'Hutan rakyat'], ['lainnya', 'Lainnya']
]);

/** Cara petani menguasai lahan (SPEK-PENDATAAN-PETANI §2). Memuat semua nilai lama KEPEMILIKAN. */
export const KEPEMILIKAN_LAHAN = daftar([
  ['milik', 'Milik sendiri'], ['sewa', 'Sewa'], ['bagi-hasil', 'Bagi hasil (maro/mertelu)'], ['gadai', 'Gadai / sanda'],
  ['pinjam', 'Pinjam / bebas sewa'], ['garapan', 'Garapan (tanah negara/perusahaan)'], ['adat', 'Tanah adat / ulayat'], ['lainnya', 'Lainnya']
]);

/** Lahan usaha tani memakai daftar yang sama; nilai lama (milik, sewa, bagi-hasil, garapan) tetap sah. */
export const KEPEMILIKAN = KEPEMILIKAN_LAHAN;

/** Bukti hak atas tanah. */
export const STATUS_KEPEMILIKAN = daftar([
  ['shm', 'Sertifikat Hak Milik (SHM)'], ['sertifikat-lain', 'Sertifikat lain (HGB/HGU/Hak Pakai)'], ['ajb', 'Akta Jual Beli (AJB)'],
  ['girik', 'Girik / Letter C / Petok D'], ['skt', 'Surat keterangan tanah dari desa'], ['adat', 'Pengakuan adat / ulayat'],
  ['perjanjian', 'Perjanjian sewa / bagi hasil'], ['belum', 'Belum ada dokumen'], ['tidak-tahu', 'Tidak tahu']
]);

/** Pekerjaan petani yang didata ("lainnya" → isian pekerjaan_lain). */
export const PEKERJAAN = daftar([
  ['petani-pemilik', 'Petani pemilik (menggarap sendiri)'], ['petani-penggarap', 'Petani penggarap / penyewa'], ['buruh-tani', 'Buruh tani'],
  ['pekebun', 'Pekebun'], ['peternak', 'Peternak'], ['penyuluh', 'Penyuluh pertanian'], ['pedagang', 'Pedagang hasil pertanian'],
  ['wiraswasta', 'Wiraswasta'], ['karyawan', 'Karyawan / pegawai'], ['pelajar', 'Pelajar / mahasiswa'], ['lainnya', 'Lainnya']
]);

export const METODE_UJI = daftar([
  ['lab', 'Laboratorium'], ['puts', 'PUTS (Perangkat Uji Tanah Sawah)'], ['putk', 'PUTK (Perangkat Uji Tanah Kering)'],
  ['ph-meter', 'pH meter / pH tanah lapangan'], ['lainnya', 'Lainnya']
]);

export const STATUS_MUSIM = daftar([['rencana', 'Rencana'], ['berjalan', 'Berjalan'], ['selesai', 'Selesai'], ['gagal', 'Gagal panen']]);

export const JENIS_KEGIATAN = daftar([
  ['olah-tanah', 'Olah tanah'], ['persemaian', 'Persemaian / pembibitan'], ['tanam', 'Tanam'], ['penyulaman', 'Penyulaman'],
  ['pemupukan', 'Pemupukan'], ['penyemprotan', 'Penyemprotan (pestisida)'], ['penyiangan', 'Penyiangan'],
  ['pengairan', 'Pengairan'], ['pengamatan', 'Pengamatan'], ['panen', 'Panen'], ['pascapanen', 'Pascapanen'], ['lainnya', 'Lainnya']
]);

export const JENIS_OPT = daftar([['hama', 'Hama'], ['penyakit', 'Penyakit'], ['gulma', 'Gulma'], ['lainnya', 'Lainnya']]);

export const BENTUK_HASIL = daftar([
  ['GKP', 'GKP (gabah kering panen)'], ['GKG', 'GKG (gabah kering giling)'], ['pipilan kering', 'Pipilan kering'],
  ['segar', 'Segar'], ['TBS', 'TBS (tandan buah segar)'], ['biji kering', 'Biji kering'], ['lainnya', 'Lainnya']
]);

/** Kelas tekstur USDA dengan nama Indonesia (dipakai juga oleh tafsir tekstur). */
export const TEKSTUR = daftar([
  ['pasir', 'Pasir'], ['pasir berlempung', 'Pasir berlempung'], ['lempung berpasir', 'Lempung berpasir'],
  ['lempung', 'Lempung'], ['lempung berdebu', 'Lempung berdebu'], ['debu', 'Debu'],
  ['lempung liat berpasir', 'Lempung liat berpasir'], ['lempung berliat', 'Lempung berliat'],
  ['lempung liat berdebu', 'Lempung liat berdebu'], ['liat berpasir', 'Liat berpasir'], ['liat berdebu', 'Liat berdebu'], ['liat', 'Liat']
]);

export const SATUAN_KEGIATAN = ['kg', 'g', 'ton', 'liter', 'ml', 'karung', 'botol', 'sachet', 'ikat', 'batang', 'bibit', 'HOK', 'jam', 'hari', 'unit', 'paket'];

export const MUSIM_SARAN = ['MT I (musim hujan / rendeng)', 'MT II (gadu)', 'MT III (kemarau)', 'Musim hujan', 'Musim kemarau', 'Tanaman tahunan'];

export const SUMBER_AIR = ['Irigasi teknis', 'Irigasi setengah teknis', 'Irigasi desa', 'Tadah hujan', 'Sumur / pompa', 'Embung', 'Sungai', 'Pasang surut'];

/** label(nilai) untuk daftar tertentu. */
export function label(list, nilai) {
  const x = list.find((o) => o.nilai === nilai);
  return x ? x.label : (nilai ?? '');
}

export const nilaiDari = (list) => list.map((o) => o.nilai);

/** Warna lencana status musim. */
export const WARNA_STATUS = { rencana: 'badge-blue', berjalan: 'badge-gold', selesai: 'badge-green', gagal: 'badge-red' };
