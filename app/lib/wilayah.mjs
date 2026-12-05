// 38 provinsi Indonesia (urut kode wilayah BPS/Kemendagri).
export const PROVINSI = [
  { kode: '11', nama: 'Aceh' },
  { kode: '12', nama: 'Sumatera Utara' },
  { kode: '13', nama: 'Sumatera Barat' },
  { kode: '14', nama: 'Riau' },
  { kode: '15', nama: 'Jambi' },
  { kode: '16', nama: 'Sumatera Selatan' },
  { kode: '17', nama: 'Bengkulu' },
  { kode: '18', nama: 'Lampung' },
  { kode: '19', nama: 'Kepulauan Bangka Belitung' },
  { kode: '21', nama: 'Kepulauan Riau' },
  { kode: '31', nama: 'DKI Jakarta' },
  { kode: '32', nama: 'Jawa Barat' },
  { kode: '33', nama: 'Jawa Tengah' },
  { kode: '34', nama: 'DI Yogyakarta' },
  { kode: '35', nama: 'Jawa Timur' },
  { kode: '36', nama: 'Banten' },
  { kode: '51', nama: 'Bali' },
  { kode: '52', nama: 'Nusa Tenggara Barat' },
  { kode: '53', nama: 'Nusa Tenggara Timur' },
  { kode: '61', nama: 'Kalimantan Barat' },
  { kode: '62', nama: 'Kalimantan Tengah' },
  { kode: '63', nama: 'Kalimantan Selatan' },
  { kode: '64', nama: 'Kalimantan Timur' },
  { kode: '65', nama: 'Kalimantan Utara' },
  { kode: '71', nama: 'Sulawesi Utara' },
  { kode: '72', nama: 'Sulawesi Tengah' },
  { kode: '73', nama: 'Sulawesi Selatan' },
  { kode: '74', nama: 'Sulawesi Tenggara' },
  { kode: '75', nama: 'Gorontalo' },
  { kode: '76', nama: 'Sulawesi Barat' },
  { kode: '81', nama: 'Maluku' },
  { kode: '82', nama: 'Maluku Utara' },
  { kode: '91', nama: 'Papua Barat' },
  { kode: '92', nama: 'Papua Barat Daya' },
  { kode: '94', nama: 'Papua' },
  { kode: '95', nama: 'Papua Selatan' },
  { kode: '96', nama: 'Papua Tengah' },
  { kode: '97', nama: 'Papua Pegunungan' }
];

export const NAMA_PROVINSI = PROVINSI.map((p) => p.nama);

/** Slug provinsi dari nama ("DI Yogyakarta" → "di-yogyakarta"); sama dengan slug src/data/wilayah/provinsi.json. */
export function slugProvinsi(nama) {
  return String(nama || '').trim().toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Cadangan bila /data/wilayah.json belum ada: 38 provinsi dengan slug (tanpa kabupaten). */
export const PROVINSI_SLUG = PROVINSI.map((p) => ({ slug: slugProvinsi(p.nama), nama: p.nama, kode_bps: p.kode }));

/** Cocokkan nama provinsi tanpa peka huruf besar/kecil; kembalikan nama baku atau null. */
export function provinsiBaku(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  const p = PROVINSI.find((x) => x.nama.toLowerCase() === t);
  return p ? p.nama : null;
}
