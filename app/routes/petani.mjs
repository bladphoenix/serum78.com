// Pendataan petani & lahan dengan klaster A/B/C (docs/SPEK-PENDATAAN-PETANI.md §3–§5, §8).
// Pemilik data = pencatat (pengguna_id); admin boleh melihat & mengelola semua petani. Data pribadi
// (nama, alamat, HP, email) tidak pernah masuk URL, log, audit, atau pesan flash: pencarian nama dikirim
// lewat POST dan disimpan sebentar di cookie HttpOnly, bukan di query string.
import { html, raw, angka, luas, tglPendek, waktuWib, nilaiInput, nilaiKoordinat } from '../lib/html.mjs';
import { validasi, tambahGalat, bersihTeks } from '../lib/validasi.mjs';
import { hmac, samaAman } from '../lib/auth.mjs';
import { catatAudit, sekarang } from '../lib/db.mjs';
import { keCsv } from '../lib/csv.mjs';
import { periksaBatas, catatKejadian, teksTunggu } from '../lib/batas-laju.mjs';
import { petaniMilik, lahanPetaniMilik, perbaruiPetaniMilik, hapusPetaniMilik } from '../lib/milik.mjs';
import { PEKERJAAN, KEPEMILIKAN_LAHAN, STATUS_KEPEMILIKAN, JENIS_LAHAN, label } from '../lib/opsi.mjs';
import { bidang, formulir, ringkasGalat, keteranganWajib, kosong, ikon, faktaGrid, tabel, kotakStat, paginasi, inputCsrf } from '../lib/tampilan.mjs';
import * as P from '../lib/petani.mjs';
import { svgPeta, proyeksikan, gabungKotak } from '../lib/peta-app.mjs';
import { kelasParameter } from '../../src/assets/js/kesuburan.js';

const T = { tolakKendali: true };
const WAJIB_LUNAK = { required: false, 'aria-required': 'true' };
const COOKIE_CARI = 's78_cari_petani';
const PATH_CARI = '/aplikasi/petani';
const PER_HALAMAN = 25;
const REMAH = [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Data Petani', url: '/aplikasi/petani' }];
const KELOMPOK_KOMODITAS = { pangan: 'Tanaman pangan', hortikultura: 'Hortikultura', perkebunan: 'Perkebunan' };
const UJI = [
  ['ph', 'pH H₂O', '', [0, 14]], ['c_organik', 'C-organik', '%', [0, 100]], ['ktk', 'KTK', 'cmol(+)/kg', [0, 500]],
  ['kb', 'KB (kejenuhan basa)', '%', [0, 200]], ['p2o5_hcl', 'P₂O₅ HCl 25%', 'mg/100 g', [0, 5000]], ['k2o_hcl', 'K₂O HCl 25%', 'mg/100 g', [0, 5000]]
];
const KOLOM_LAHAN = ['nama', 'luas_m2', 'jenis_lahan', 'komoditas', 'komoditas_lain', 'kepemilikan', 'status_kepemilikan', 'provinsi', 'kabupaten_kode', 'kabupaten',
  'kecamatan', 'desa', 'lat', 'lng', 'jenis_tanah', 'ph', 'c_organik', 'ktk', 'kb', 'p2o5_hcl', 'k2o_hcl', 'catatan'];
const LOKASI = ['provinsi', 'kabupaten_kode', 'kabupaten', 'kecamatan', 'desa'];
const BATAS_BAWAAN = { petani: { maks: 120, jendelaMs: 3600000 }, lahan: { maks: 360, jendelaMs: 3600000 } };
const KELAS_KLASTER = { A: 'k-a', B: 'k-b', C: 'k-c' };

const TEKS_PERSETUJUAN = html`Petani yang didata telah memberi persetujuan agar datanya dicatat untuk pendataan dan pemetaan potensi lahan sesuai <a href="/kebijakan-privasi/#pendataan-petani" target="_blank" rel="noopener">Kebijakan Privasi</a> (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi).`;

const centang = (v) => ['1', 'on', 'ya', 'true', 'yes'].includes(String(v ?? '').trim().toLowerCase());
/** Luas untuk sel tabel: "5.000 m²" dan "(0,5 ha)" masing-masing tak terputus; lipatan hanya di antaranya. */
function luasSel(m2) {
  const t = luas(m2);
  const i = t.indexOf(' (');
  return i < 0 ? html`<span class="tak-putus">${t}</span>` : html`<span class="tak-putus">${t.slice(0, i)}</span> <span class="tak-putus">${t.slice(i + 1)}</span>`;
}
const namaBidang = (l, i) => l.nama || `Bidang ${i + 1}`;
const kelasKlaster = (k) => KELAS_KLASTER[k] || 'k-na';
const teksKlaster = (k) => (P.KLASTER.includes(k) ? P.LABEL_KLASTER[k] : 'Tanpa klaster');
const telUri = (d) => `tel:+62${String(d).slice(1)}`;
// Bagian lokal & domain di-percent-encode: "?", "&", "#" dalam email (sah menurut pola) tidak boleh menjadi
// parameter mailto (mis. "x@contoh.id?bcc=…" menambah penerima/isi saat admin mengeklik tautan).
const mailtoUri = (e) => `mailto:${String(e).split('@').map(encodeURIComponent).join('@')}`;

// ------------------------------------------------------------------ pilihan formulir

// Nilai tersimpan yang sudah tidak ada di data situs tetap ditawarkan ("(tersimpan)") agar data lama bisa
// diubah tanpa kehilangan nilainya — hanya bila bentuknya sah (slug/kode), bukan sembarang isian.
const RE_SLUG_LAMA = /^[a-z0-9-]{1,64}$/;
const RE_KODE_LAMA = /^\d{2}\.\d{2}$/;

function opsiProvinsi(c, lama) {
  const out = c.data.provinsiDaftar().map((p) => ({ nilai: p.slug, label: p.nama }));
  if (lama && RE_SLUG_LAMA.test(lama) && !c.data.provinsi(lama)) out.push({ nilai: lama, label: `${lama} (tersimpan)` });
  return out;
}

function opsiKabupaten(c, lamaKode, lamaNama) {
  const grup = new Map();
  for (const k of c.data.kabupatenDaftar()) {
    if (!grup.has(k.provinsi)) grup.set(k.provinsi, []);
    grup.get(k.provinsi).push({ nilai: k.kode, label: k.nama });
  }
  const out = c.data.provinsiDaftar().filter((p) => grup.has(p.slug)).map((p) => ({ grup: p.nama, data: p.slug, opsi: grup.get(p.slug) }));
  if (lamaKode && RE_KODE_LAMA.test(lamaKode) && !c.data.kabupaten(lamaKode)) out.push({ nilai: lamaKode, label: `${lamaNama || lamaKode} (tersimpan)` });
  return out;
}

function opsiKomoditas(c, lama) {
  const daftar = c.data.komoditasDaftar();
  const out = [];
  for (const [kel, nama] of Object.entries(KELOMPOK_KOMODITAS)) {
    const opsi = daftar.filter((k) => k.kelompok === kel).map((k) => ({ nilai: k.slug, label: k.nama }));
    if (opsi.length) out.push({ grup: nama, opsi });
  }
  const sisa = daftar.filter((k) => !Object.hasOwn(KELOMPOK_KOMODITAS, k.kelompok)).map((k) => ({ nilai: k.slug, label: k.nama }));
  if (sisa.length) out.push({ grup: 'Komoditas lain', opsi: sisa });
  if (lama && lama !== 'lainnya' && RE_SLUG_LAMA.test(lama) && !c.data.komoditas(lama)) out.push({ nilai: lama, label: `${lama} (tersimpan)` });
  out.push({ nilai: 'lainnya', label: 'Lainnya (tulis di “Tanaman lain”)' });
  return out;
}

function opsiTanah(c, lama) {
  const out = c.data.tanahDaftar().map((t) => ({ nilai: t.slug, label: t.nama }));
  if (lama && RE_SLUG_LAMA.test(lama) && !c.data.tanah(lama)) out.push({ nilai: lama, label: `${lama} (tersimpan)` });
  return out;
}

// ------------------------------------------------------------------ skema & validasi

/** Kolom kabupaten: <select> kode bila wilayah.json ada, selain itu isian teks bebas. */
function skemaWilayah(c, pre, { wajib, lama }) {
  const prov = c.data.provinsiDaftar().map((p) => p.slug);
  if (lama && lama.provinsi && !prov.includes(lama.provinsi)) prov.push(lama.provinsi);
  const s = { [pre + 'provinsi']: { tipe: 'enum', label: 'Provinsi', wajib, pilihan: prov } };
  if (c.data.adaKabupaten()) {
    const kode = c.data.kabupatenDaftar().map((k) => k.kode);
    if (lama && lama.kabupaten_kode && !kode.includes(lama.kabupaten_kode)) kode.push(lama.kabupaten_kode);
    s[pre + 'kabupaten_kode'] = { tipe: 'enum', label: 'Kabupaten/kota', wajib, pilihan: kode };
  } else {
    s[pre + 'kabupaten'] = { tipe: 'teks', label: 'Kabupaten/kota', wajib, maks: 80, ...T };
  }
  s[pre + 'kecamatan'] = { tipe: 'teks', label: 'Kecamatan', maks: 80, ...T };
  s[pre + 'desa'] = { tipe: 'teks', label: 'Desa/kelurahan', maks: 80, ...T };
  return s;
}

/** Hapus galat kolom yang tidak berlaku (mis. lokasi lahan saat "sama dengan alamat petani"). */
function abaikanGalat(h, nama) {
  for (const k of nama) delete h.galat[k];
  h.sah = Object.keys(h.galat).length === 0;
}

/** Lengkapi kabupaten_kode + nama kabupaten; kabupaten harus milik provinsi terpilih. */
function periksaWilayah(c, h, pre, lama) {
  const n = h.nilai;
  const prov = n[pre + 'provinsi'];
  if (c.data.adaKabupaten()) {
    const kode = n[pre + 'kabupaten_kode'] || null;
    n[pre + 'kabupaten_kode'] = kode;
    n[pre + 'kabupaten'] = null;
    if (!kode) return;
    const kab = c.data.kabupaten(kode);
    if (kab) {
      if (prov && kab.provinsi !== prov) tambahGalat(h, pre + 'kabupaten_kode', `Kabupaten/kota ini bukan bagian dari Provinsi ${c.data.namaProvinsi(prov)}.`);
      else n[pre + 'kabupaten'] = kab.nama;
    } else if (lama && kode === lama.kabupaten_kode) {
      n[pre + 'kabupaten'] = lama.kabupaten; // kode lama yang sudah tidak ada di data wilayah
    }
  } else {
    const nama = n[pre + 'kabupaten'] || null;
    n[pre + 'kabupaten'] = nama;
    n[pre + 'kabupaten_kode'] = lama && nama && nama === lama.kabupaten && prov === lama.provinsi ? lama.kabupaten_kode : null;
  }
}

function skemaPetani(c, lama) {
  return {
    nama: { tipe: 'teks', label: 'Nama', wajib: true, maks: 120, minPanjang: 2, ...T },
    alamat: { tipe: 'teks', label: 'Alamat', maks: 200, ...T },
    ...skemaWilayah(c, '', { wajib: true, lama }),
    telepon: { tipe: 'teks', label: 'Nomor HP', maks: 30, ...T },
    email: { tipe: 'email', label: 'Email', ...T },
    pekerjaan: { tipe: 'enum', label: 'Pekerjaan', wajib: true, pilihan: PEKERJAAN },
    pekerjaan_lain: { tipe: 'teks', label: 'Pekerjaan lainnya', maks: 80, ...T },
    kelompok_tani: { tipe: 'teks', label: 'Kelompok tani', maks: 120, ...T },
    catatan: { tipe: 'teks', label: 'Catatan', maks: 1000, multibaris: true, ...T },
    persetujuan: { tipe: 'centang', label: 'Persetujuan', wajib: true, pesanWajib: 'Centang persetujuan: data petani hanya boleh dicatat bila petani sudah setuju.' }
  };
}

function validasiPetani(c, lama = null) {
  const h = validasi(skemaPetani(c, lama), c.body);
  const n = h.nilai;
  if (!h.galat.telepon) {
    const t = P.normalTelepon(n.telepon);
    if (t.galat) tambahGalat(h, 'telepon', t.galat);
    else n.telepon = t.nilai;
  }
  if (n.pekerjaan === 'lainnya') {
    if (!n.pekerjaan_lain && !h.galat.pekerjaan_lain) tambahGalat(h, 'pekerjaan_lain', 'Tulis pekerjaan bila memilih “Lainnya”.');
  } else {
    n.pekerjaan_lain = null;
    abaikanGalat(h, ['pekerjaan_lain']); // isian tersembunyi yang tidak berlaku tidak boleh menghalangi
  }
  periksaWilayah(c, h, '', lama);
  n.persetujuan = 1;
  return h;
}

function skemaLahan(c, lama) {
  const kom = c.data.komoditasDaftar().map((k) => k.slug);
  if (lama && lama.komoditas && lama.komoditas !== 'lainnya' && !kom.includes(lama.komoditas)) kom.push(lama.komoditas);
  const tanah = c.data.tanahDaftar().map((t) => t.slug);
  if (lama && lama.jenis_tanah && !tanah.includes(lama.jenis_tanah)) tanah.push(lama.jenis_tanah);
  const s = {
    l_nama: { tipe: 'teks', label: 'Nama lahan', maks: 120, ...T },
    l_luas_m2: { tipe: 'luas', label: 'Luas lahan', wajib: true, lebihDari: 0, maks: 1e9 },
    l_jenis_lahan: { tipe: 'enum', label: 'Jenis lahan', wajib: true, pilihan: JENIS_LAHAN },
    l_komoditas: { tipe: 'enum', label: 'Jenis tanaman', wajib: true, pilihan: [...kom, 'lainnya'] },
    l_komoditas_lain: { tipe: 'teks', label: 'Tanaman lain', maks: 400, ...T },
    l_kepemilikan: { tipe: 'enum', label: 'Kepemilikan lahan', wajib: true, pilihan: KEPEMILIKAN_LAHAN },
    l_status_kepemilikan: { tipe: 'enum', label: 'Status kepemilikan', wajib: true, pilihan: STATUS_KEPEMILIKAN },
    l_lokasi_sama: { tipe: 'centang', label: 'Lokasi sama dengan alamat petani' },
    ...skemaWilayah(c, 'l_', { wajib: false, lama }),
    l_lat: { tipe: 'koordinat', label: 'Lintang (latitude)' },
    l_lng: { tipe: 'koordinat', label: 'Bujur (longitude)' },
    l_jenis_tanah: tanah.length ? { tipe: 'enum', label: 'Jenis tanah', pilihan: tanah } : { tipe: 'teks', label: 'Jenis tanah', maks: 80, ...T },
    l_catatan: { tipe: 'teks', label: 'Catatan lahan', maks: 1000, multibaris: true, ...T }
  };
  for (const [id, lbl, , [min, maks]] of UJI) s['l_' + id] = { tipe: 'angka', label: lbl, min, maks };
  return s;
}

/** Validasi bidang lahan (kolom berawalan l_). `petani` = alamat petani untuk "lokasi sama". */
function validasiLahan(c, petani, lama = null) {
  const h = validasi(skemaLahan(c, lama), c.body, { satuanLuas: c.data.faktorLuas() });
  const n = h.nilai;
  if (!h.galat.l_komoditas_lain) {
    const r = P.uraiTanamanLain(n.l_komoditas_lain, c.data);
    if (r.galat) tambahGalat(h, 'l_komoditas_lain', r.galat);
    else n.l_komoditas_lain = r.nilai;
  }
  if (n.l_komoditas === 'lainnya' && !n.l_komoditas_lain && !h.galat.l_komoditas_lain) tambahGalat(h, 'l_komoditas_lain', 'Tulis nama tanaman di “Tanaman lain” bila jenis tanaman “Lainnya”.');
  // Koordinat: keduanya atau tidak sama sekali, dan di wilayah Indonesia.
  const adaLat = n.l_lat !== null && n.l_lat !== undefined;
  const adaLng = n.l_lng !== null && n.l_lng !== undefined;
  if (adaLat && (n.l_lat < -11.5 || n.l_lat > 6.5)) tambahGalat(h, 'l_lat', 'Lintang di luar wilayah Indonesia (−11,5 sampai 6,5).');
  if (adaLng && (n.l_lng < 94.5 || n.l_lng > 141.5)) tambahGalat(h, 'l_lng', 'Bujur di luar wilayah Indonesia (94,5 sampai 141,5).');
  if (adaLat !== adaLng && !h.galat.l_lat && !h.galat.l_lng) tambahGalat(h, adaLat ? 'l_lng' : 'l_lat', 'Isi lintang dan bujur sekaligus (atau kosongkan keduanya).');
  if (n.l_lokasi_sama) {
    for (const k of LOKASI) n['l_' + k] = petani ? (petani[k] ?? null) : null;
    abaikanGalat(h, LOKASI.map((k) => 'l_' + k));
  } else {
    if (!n.l_provinsi && !h.galat.l_provinsi) tambahGalat(h, 'l_provinsi', 'Pilih provinsi lahan, atau centang “sama dengan alamat petani”.');
    const kunciKab = c.data.adaKabupaten() ? 'l_kabupaten_kode' : 'l_kabupaten';
    if (!n[kunciKab] && !h.galat[kunciKab]) tambahGalat(h, kunciKab, 'Isi kabupaten/kota lahan, atau centang “sama dengan alamat petani”.');
    periksaWilayah(c, h, 'l_', lama);
  }
  return h;
}

/** Nilai tervalidasi (l_*) → kolom petani_lahan. */
function dataLahan(n) {
  return Object.fromEntries(KOLOM_LAHAN.map((k) => [k, n['l_' + k] ?? null]));
}

// ------------------------------------------------------------------ nilai formulir

function nilaiFormPetani(p) {
  return { ...p, telepon: p.telepon ? P.formatTelepon(p.telepon) : '', persetujuan: '1' };
}

function nilaiFormLahan(c, l, p) {
  const m = { l_lokasi_sama: P.lokasiSama(l, p) ? '1' : '', l_luas_m2: nilaiInput(l.luas_m2), l_luas_m2_satuan: 'm2', l_lat: nilaiKoordinat(l.lat), l_lng: nilaiKoordinat(l.lng) };
  for (const k of ['nama', 'jenis_lahan', 'komoditas', 'kepemilikan', 'status_kepemilikan', 'provinsi', 'kabupaten_kode', 'kabupaten', 'kecamatan', 'desa', 'jenis_tanah', 'catatan']) m['l_' + k] = l[k] ?? '';
  m.l_komoditas_lain = P.daftarTanamanLain(c.data, l.komoditas_lain).join(', ');
  for (const [id] of UJI) m['l_' + id] = nilaiInput(l[id]);
  return m;
}

// ------------------------------------------------------------------ potongan formulir

function bidangWilayah(c, { pre, grup, m, g, wajib, lunak = false, auto = false }) {
  const attrWajib = lunak ? WAJIB_LUNAK : {};
  const kab = c.data.adaKabupaten()
    ? bidang({
      nama: pre + 'kabupaten_kode', tipe: 'select', label: 'Kabupaten/kota', pilihan: opsiKabupaten(c, m[pre + 'kabupaten_kode'], m[pre + 'kabupaten']),
      kosong: '— Pilih kabupaten/kota —', nilai: m[pre + 'kabupaten_kode'], galat: g[pre + 'kabupaten_kode'], wajib,
      hint: 'Dikelompokkan per provinsi; harus berada di provinsi yang dipilih.', attrs: { ...attrWajib, 'data-wilayah-kabupaten': grup, ...(auto ? { autocomplete: 'address-level2' } : {}) }
    })
    : bidang({
      nama: pre + 'kabupaten', label: 'Kabupaten/kota', nilai: m[pre + 'kabupaten'], galat: g[pre + 'kabupaten'], wajib, maks: 80,
      hint: 'Mis. Kabupaten Malang atau Kota Batu.', attrs: { ...attrWajib, ...(auto ? { autocomplete: 'address-level2' } : {}) }
    });
  return html`${bidang({ nama: pre + 'provinsi', tipe: 'select', label: 'Provinsi', pilihan: opsiProvinsi(c, m[pre + 'provinsi']), kosong: '— Pilih provinsi —', nilai: m[pre + 'provinsi'], galat: g[pre + 'provinsi'], wajib, attrs: { ...attrWajib, 'data-wilayah-provinsi': grup, ...(auto ? { autocomplete: 'address-level1' } : {}) } })}
${kab}
${bidang({ nama: pre + 'kecamatan', label: 'Kecamatan', nilai: m[pre + 'kecamatan'], galat: g[pre + 'kecamatan'], maks: 80, attrs: auto ? { autocomplete: 'address-level3' } : {} })}
${bidang({ nama: pre + 'desa', label: 'Desa/kelurahan', nilai: m[pre + 'desa'], galat: g[pre + 'desa'], maks: 80, attrs: auto ? { autocomplete: 'address-level4' } : {} })}`;
}

/**
 * Isian bidang lahan. gabung = true di formulir "Daftarkan petani" (bisa dilewati lewat centang ada_lahan;
 * atribut required diganti aria-required agar formulir tetap bisa dikirim tanpa JS bila centang dilepas).
 */
function bagianLahan(c, m, g, { gabung = false, petani = null } = {}) {
  const w = gabung ? WAJIB_LUNAK : {};
  const ujiTerisi = UJI.some(([id]) => (m['l_' + id] ?? '') !== '' || g['l_' + id]);
  const alamatPetani = petani ? P.alamatLengkap(petani, c.data) : '';
  const tanahOpsi = opsiTanah(c, m.l_jenis_tanah);
  const isi = html`<div class="form-grid dua-kolom">
${bidang({ nama: 'l_nama', label: 'Nama lahan', nilai: m.l_nama, galat: g.l_nama, maks: 120, hint: 'Opsional, mis. Sawah blok A atau Tegal Kidul.' })}
${bidang({ nama: 'l_luas_m2', tipe: 'luas', label: 'Luas lahan', nilai: m.l_luas_m2, nilaiSatuan: m.l_luas_m2_satuan, satuanLuas: c.data.satuanLuas(), galat: g.l_luas_m2, wajib: true, attrs: w, hint: 'm², are, ha, atau satuan lokal (bata, tumbak, …). Disimpan dalam m².' })}
${bidang({ nama: 'l_jenis_lahan', tipe: 'select', label: 'Jenis lahan', pilihan: JENIS_LAHAN, kosong: '— Pilih jenis lahan —', nilai: m.l_jenis_lahan, galat: g.l_jenis_lahan, wajib: true, attrs: w })}
${bidang({ nama: 'l_komoditas', tipe: 'select', label: 'Jenis tanaman', pilihan: opsiKomoditas(c, m.l_komoditas), kosong: '— Pilih tanaman utama —', nilai: m.l_komoditas, galat: g.l_komoditas, wajib: true, attrs: w, hint: 'Tanaman utama di bidang ini. Padi, bawang merah, dan cabai memakai klaster peta potensi provinsi.' })}
${bidang({ nama: 'l_komoditas_lain', label: 'Tanaman lain', nilai: m.l_komoditas_lain, galat: g.l_komoditas_lain, maks: 400, hint: 'Opsional; pisahkan dengan koma, mis. jagung, kacang tanah (maks. 10).' })}
${bidang({ nama: 'l_kepemilikan', tipe: 'select', label: 'Kepemilikan lahan', pilihan: KEPEMILIKAN_LAHAN, kosong: '— Pilih —', nilai: m.l_kepemilikan, galat: g.l_kepemilikan, wajib: true, attrs: w, hint: 'Cara petani menguasai lahan.' })}
${bidang({ nama: 'l_status_kepemilikan', tipe: 'select', label: 'Status kepemilikan', pilihan: STATUS_KEPEMILIKAN, kosong: '— Pilih —', nilai: m.l_status_kepemilikan, galat: g.l_status_kepemilikan, wajib: true, attrs: w, hint: 'Bukti hak atas tanah.' })}
${tanahOpsi.length
    ? bidang({ nama: 'l_jenis_tanah', tipe: 'select', label: 'Jenis tanah', pilihan: tanahOpsi, kosong: '— Tidak tahu —', nilai: m.l_jenis_tanah, galat: g.l_jenis_tanah, hint: html`Opsional. Lihat <a href="/tanah/jenis-tanah-indonesia/" target="_blank" rel="noopener">jenis tanah Indonesia</a>.` })
    : bidang({ nama: 'l_jenis_tanah', label: 'Jenis tanah', nilai: m.l_jenis_tanah, galat: g.l_jenis_tanah, maks: 80, hint: 'Opsional.' })}
</div>
<fieldset class="sub-fieldset"><legend>Lokasi lahan</legend>
${bidang({ nama: 'l_lokasi_sama', tipe: 'centang', label: 'Sama dengan alamat petani', nilai: m.l_lokasi_sama, galat: g.l_lokasi_sama, hint: alamatPetani ? `Alamat petani: ${alamatPetani}.` : 'Hapus centang bila lahan berada di desa/kabupaten lain.' })}
<div class="form-grid dua-kolom" data-bila-tidak-centang="l_lokasi_sama">
${bidangWilayah(c, { pre: 'l_', grup: 'lahan', m, g, wajib: true, lunak: true })}
</div>
<div class="form-grid dua-kolom">
${bidang({ nama: 'l_lat', label: 'Lintang (latitude)', nilai: m.l_lat, galat: g.l_lat, maks: 20, hint: 'Opsional. Titik desimal; selatan khatulistiwa negatif, mis. -7.250445.', attrs: { inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false' } })}
${bidang({ nama: 'l_lng', label: 'Bujur (longitude)', nilai: m.l_lng, galat: g.l_lng, maks: 20, hint: 'Mis. 112.630000. Wilayah Indonesia: 94,5–141,5.', attrs: { inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false' } })}
<div class="field span-all lokasi-kotak" data-lokasi-saya data-lat="l_lat" data-lng="l_lng" hidden><button type="button" class="btn btn-secondary" data-lokasi-tombol>${ikon('lokasi')}Pakai lokasi saya</button><span class="hint" data-lokasi-status aria-live="polite">Isi koordinat dari GPS ponsel — tekan saat berdiri di lahan.</span></div>
</div>
</fieldset>
<details class="faq uji-lahan"${ujiTerisi ? raw(' open') : ''}><summary>Hasil uji tanah (opsional)</summary>
<p class="small muted">Bila KTK, KB, P₂O₅ HCl 25%, K₂O HCl 25%, dan C-organik lengkap, klaster bidang dihitung dari status kesuburan tanah (Pusat Penelitian Tanah 1995).</p>
<div class="form-grid dua-kolom">${UJI.map(([id, lbl, satuan]) => bidang({ nama: 'l_' + id, tipe: 'angka', label: lbl, satuan: satuan || null, nilai: m['l_' + id], galat: g['l_' + id] }))}</div>
</details>
${bidang({ nama: 'l_catatan', tipe: 'textarea', label: 'Catatan lahan', nilai: m.l_catatan, galat: g.l_catatan, maks: 1000, lebar: true, hint: 'Mis. sumber air, kendala banjir/kekeringan, riwayat tanam.' })}`;
  if (!gabung) return isi;
  return html`<fieldset class="fieldset-lahan"><legend>Lahan</legend>
${bidang({ nama: 'ada_lahan', tipe: 'centang', label: 'Isi data lahan pertama sekarang', nilai: m.ada_lahan, hint: 'Bidang berikutnya bisa ditambahkan dari halaman petani. Hapus centang bila petani belum/tidak menggarap lahan.' })}
<div data-bila-centang="ada_lahan">${isi}</div>
</fieldset>`;
}

function formPetani(c, { aksi, m, g, batal, tombol, baru = false, peringatan = null }) {
  return formulir(c, {
    aksi, tombol, batal,
    attrs: { 'data-form-petani': '', autocomplete: 'off' }, // data pihak ketiga: tanpa isi otomatis peramban
    isi: html`${peringatan || ''}${ringkasGalat(g)}${keteranganWajib()}
<fieldset><legend>Identitas petani</legend><div class="form-grid dua-kolom">
${bidang({ nama: 'nama', label: 'Nama', nilai: m.nama, galat: g.nama, wajib: true, maks: 120, hint: 'Nama lengkap petani.', attrs: { autocomplete: 'off' } })}
${bidang({ nama: 'telepon', tipe: 'tel', label: 'Nomor HP', nilai: m.telepon, galat: g.telepon, maks: 30, hint: 'Opsional, mis. 0812-3456-7890 atau +62 812-3456-7890.', attrs: { autocomplete: 'off', inputmode: 'tel' } })}
${bidang({ nama: 'email', tipe: 'email', label: 'Email', nilai: m.email, galat: g.email, maks: 254, hint: 'Opsional.', attrs: { autocomplete: 'off', spellcheck: 'false' } })}
${bidang({ nama: 'pekerjaan', tipe: 'select', label: 'Pekerjaan', pilihan: PEKERJAAN, kosong: '— Pilih pekerjaan —', nilai: m.pekerjaan, galat: g.pekerjaan, wajib: true })}
<div class="bersyarat" data-bila-nilai="pekerjaan=lainnya">${bidang({ nama: 'pekerjaan_lain', label: 'Pekerjaan lainnya', nilai: m.pekerjaan_lain, galat: g.pekerjaan_lain, wajib: true, maks: 80, attrs: WAJIB_LUNAK, hint: 'Diisi bila pekerjaan “Lainnya”.' })}</div>
${bidang({ nama: 'kelompok_tani', label: 'Kelompok tani', nilai: m.kelompok_tani, galat: g.kelompok_tani, maks: 120, hint: 'Opsional, mis. Poktan Sri Rejeki.' })}
</div></fieldset>
<fieldset><legend>Alamat</legend><div class="form-grid dua-kolom">
${bidang({ nama: 'alamat', label: 'Alamat', nilai: m.alamat, galat: g.alamat, maks: 200, lebar: true, hint: 'Jalan/dusun, RT/RW.', attrs: { autocomplete: 'off' } })}
${bidangWilayah(c, { pre: '', grup: 'petani', m, g, wajib: true })}
</div></fieldset>
${baru ? bagianLahan(c, m, g, { gabung: true }) : html`<p class="small muted">Lahan yang lokasinya sama dengan alamat lama ikut diperbarui bila alamat petani diubah.</p>`}
<fieldset><legend>Catatan &amp; persetujuan</legend><div class="form-grid">
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 1000, lebar: true, hint: 'Opsional, mis. kebutuhan pendampingan.' })}
${bidang({ nama: 'persetujuan', tipe: 'centang', label: TEKS_PERSETUJUAN, nilai: m.persetujuan, galat: g.persetujuan, wajib: true, hint: 'Bila petani menarik persetujuannya, hapus datanya.' })}
</div></fieldset>`
  });
}

function formLahan(c, { aksi, m, g, batal, tombol, petani }) {
  return formulir(c, {
    aksi, tombol, batal,
    attrs: { 'data-form-petani': '', autocomplete: 'off' }, // data pihak ketiga: tanpa isi otomatis peramban
    isi: html`${ringkasGalat(g)}${keteranganWajib()}<fieldset><legend>Lahan</legend>${bagianLahan(c, m, g, { petani })}</fieldset>`
  });
}

// ------------------------------------------------------------------ batas laju & duplikat

function batasBuat(c, jenis) {
  const kunci = `${jenis === 'petani' ? 'petani-buat' : 'lahan-petani-buat'}:${c.pengguna.id}`;
  const b = c.konfig.batas || {};
  const konf = (jenis === 'petani' ? b.petaniPengguna : b.lahanPetaniPengguna) || BATAS_BAWAAN[jenis];
  return { kunci, ...periksaBatas(c.db, kunci, konf) };
}

function pesanBatas(c, b, apa) {
  c.headerTambahan['Retry-After'] = String(b.tungguDetik);
  return html`<div class="flash flash-error" role="alert">Terlalu banyak ${apa} dibuat dalam satu jam. Coba lagi dalam ${teksTunggu(b.tungguDetik)}.</div>`;
}

/** Petani lain milik pencatat yang sama dengan nama + nomor HP sama (peringatan lunak). */
function cariDuplikat(c, n, pencatatId, kecualiId = 0) {
  if (!n.telepon || !n.nama) return [];
  return c.db.all('SELECT id, nama FROM petani WHERE pengguna_id = ? AND telepon = ? AND nama = ? COLLATE NOCASE AND id <> ? ORDER BY id LIMIT 5', pencatatId, n.telepon, n.nama, kecualiId);
}

function peringatanDuplikat(dup) {
  return html`<div class="callout warn" role="alert"><p class="callout-title">${ikon('peringatan')}Petani ini mungkin sudah dicatat</p>
<p>Sudah ada petani dengan nama dan nomor HP yang sama: ${dup.map((d, i) => html`${i ? ', ' : ''}<a href="/aplikasi/petani/${d.id}">${d.nama}</a>`)}. Bila orangnya sama, tambahkan lahannya dari halaman petani itu. Bila memang orang lain, tekan tombol simpan sekali lagi.</p>
<input type="hidden" name="lanjut_duplikat" value="1"></div>`;
}

// ------------------------------------------------------------------ saringan (pencarian nama lewat POST + cookie)

const RE_SLUG = /^[a-z0-9-]{1,64}$/;

function bacaSaringan(ambil, q = '') {
  const v = (k) => { const x = ambil(k); return typeof x === 'string' ? x.trim() : ''; };
  const slug = (k) => (RE_SLUG.test(v(k)) ? v(k) : '');
  const dariDaftar = (k, list) => (list.some((o) => o.nilai === v(k)) ? v(k) : '');
  return {
    q,
    provinsi: slug('provinsi'),
    kabupaten: /^\d{2}\.\d{2}$/.test(v('kabupaten')) ? v('kabupaten') : '',
    komoditas: slug('komoditas'),
    klaster: ['A', 'B', 'C', 'tanpa'].includes(v('klaster')) ? v('klaster') : '',
    kepemilikan: dariDaftar('kepemilikan', KEPEMILIKAN_LAHAN),
    status: dariDaftar('status', STATUS_KEPEMILIKAN)
  };
}

// Cookie cari = "<tanda>.<kata>". Tanda HMAC terikat sesi: kata cari (bisa berupa nama petani) milik akun
// lain di peramban bersama — setelah keluar lalu masuk sebagai akun lain — tidak dipakai dan tidak ditampilkan.
const tandaCari = (c, q) => hmac(c.app.kunciFlash, `cari-petani:${c.sesi ? c.sesi.idHash : '-'}:${q}`).slice(0, 22);

function bacaCookieCari(c) {
  const v = String(c.cookies[COOKIE_CARI] || '');
  const i = v.indexOf('.');
  if (i !== 22) return '';
  const q = v.slice(i + 1);
  return samaAman(v.slice(0, i), tandaCari(c, q)) ? bersihTeks(q).slice(0, 100) : '';
}

/** Saringan dari kueri GET; kata cari nama hanya dari cookie bertanda sesi ini (bila ?cari=1). */
function saringanGet(c) {
  let q = '';
  if (c.query.get('cari') === '1') q = bacaCookieCari(c);
  else if (c.cookies[COOKIE_CARI]) c.hapusCookie(COOKIE_CARI, PATH_CARI);
  return bacaSaringan((k) => c.query.get(k), q);
}

/** Kueri URL saringan (tanpa nama; cukup penanda cari=1). */
function kueri(s, tambahan = {}) {
  const o = {};
  for (const k of ['provinsi', 'kabupaten', 'komoditas', 'klaster', 'kepemilikan', 'status']) if (s[k]) o[k] = s[k];
  if (s.q) o.cari = '1';
  for (const [k, v] of Object.entries(tambahan)) if (v !== '' && v !== null && v !== undefined) o[k] = String(v);
  const t = new URLSearchParams(o).toString();
  return t ? `?${t}` : '';
}

const adaSaringan = (s) => Boolean(s.q || s.provinsi || s.kabupaten || s.komoditas || s.klaster || s.kepemilikan || s.status);

function saring(c) {
  const q = bersihTeks(c.body.get('q') || '').slice(0, 100);
  if (q) c.aturCookie(COOKIE_CARI, `${tandaCari(c, q)}.${q}`, { path: PATH_CARI, maxAge: 3600 });
  else if (c.cookies[COOKIE_CARI]) c.hapusCookie(COOKIE_CARI, PATH_CARI);
  const s = bacaSaringan((k) => c.body.get(k), q);
  const tujuan = c.body.get('tujuan') === 'peta' ? '/aplikasi/petani/peta' : '/aplikasi/petani';
  return c.alihkan(tujuan + kueri(s));
}

function formSaringan(c, s, { tujuan = 'daftar', uid }) {
  const syarat = uid === null ? '' : 'WHERE p.pengguna_id = ?';
  const param = uid === null ? [] : [uid];
  const prov = c.db.all(`SELECT DISTINCT p.provinsi AS slug FROM petani p ${syarat}`, ...param).map((r) => r.slug);
  const kab = c.db.all(`SELECT p.kabupaten_kode AS kode, MAX(p.kabupaten) AS nama, MAX(p.provinsi) AS provinsi FROM petani p
    ${syarat ? `${syarat} AND` : 'WHERE'} p.kabupaten_kode IS NOT NULL GROUP BY p.kabupaten_kode`, ...param);
  const kom = c.db.all(`SELECT DISTINCT l.komoditas AS slug FROM petani_lahan l JOIN petani p ON p.id = l.petani_id ${syarat}`, ...param).map((r) => r.slug);
  if (s.provinsi && !prov.includes(s.provinsi)) prov.push(s.provinsi);
  if (s.komoditas && !kom.includes(s.komoditas)) kom.push(s.komoditas);
  const opsiProv = prov.map((slug) => ({ nilai: slug, label: c.data.namaProvinsi(slug) })).sort((a, b) => a.label.localeCompare(b.label, 'id'));
  const grupKab = new Map();
  for (const k of kab) {
    if (!grupKab.has(k.provinsi)) grupKab.set(k.provinsi, []);
    grupKab.get(k.provinsi).push({ nilai: k.kode, label: k.nama || k.kode });
  }
  const opsiKab = [...grupKab.entries()].sort((a, b) => c.data.namaProvinsi(a[0]).localeCompare(c.data.namaProvinsi(b[0]), 'id'))
    .map(([slug, opsi]) => ({ grup: c.data.namaProvinsi(slug), data: slug, opsi: opsi.sort((a, b) => a.label.localeCompare(b.label, 'id')) }));
  if (s.kabupaten && !kab.some((k) => k.kode === s.kabupaten)) opsiKab.push({ nilai: s.kabupaten, label: (c.data.kabupaten(s.kabupaten) || {}).nama || s.kabupaten });
  const opsiKom = kom.map((slug) => ({ nilai: slug, label: P.namaKomoditas(c.data, slug) })).sort((a, b) => a.label.localeCompare(b.label, 'id'));
  const pilih = (nama, lbl, opsi, nilai, semua, attrs = {}) => bidang({ nama, tipe: 'select', label: lbl, pilihan: opsi, kosong: semua, nilai, attrs });
  return html`<form method="post" action="/aplikasi/petani/saring" class="filter-bar filter-petani" role="search">${inputCsrf(c)}<input type="hidden" name="tujuan" value="${tujuan === 'peta' ? 'peta' : 'daftar'}">
${bidang({ nama: 'q', tipe: 'search', label: 'Cari nama', nilai: s.q, maks: 100, attrs: { autocomplete: 'off' } })}
${pilih('provinsi', 'Provinsi', opsiProv, s.provinsi, 'Semua provinsi', { 'data-wilayah-provinsi': 'saring' })}
${pilih('kabupaten', 'Kabupaten/kota', opsiKab, s.kabupaten, 'Semua kabupaten/kota', { 'data-wilayah-kabupaten': 'saring' })}
${pilih('komoditas', 'Jenis tanaman', opsiKom, s.komoditas, 'Semua tanaman')}
${pilih('klaster', 'Klaster', [...P.KLASTER.map((k) => ({ nilai: k, label: P.LABEL_KLASTER[k] })), { nilai: 'tanpa', label: 'Tanpa klaster' }], s.klaster, 'Semua klaster')}
${pilih('kepemilikan', 'Kepemilikan lahan', KEPEMILIKAN_LAHAN, s.kepemilikan, 'Semua')}
${pilih('status', 'Status kepemilikan', STATUS_KEPEMILIKAN, s.status, 'Semua')}
<div class="field field-tombol"><button type="submit" class="btn btn-secondary">Terapkan</button>${adaSaringan(s) ? html`<a class="btn btn-ghost" href="${tujuan === 'peta' ? '/aplikasi/petani/peta' : '/aplikasi/petani'}">Hapus saringan</a>` : ''}</div>
</form>`;
}

// ------------------------------------------------------------------ daftar

function ringkasanKlaster(r) {
  return html`<ul class="klaster-ringkas" aria-label="Petani per klaster">${['A', 'B', 'C'].map((k) => html`<li>${P.lencanaKlaster(k)}<strong>${angka(r.klaster[k], 0)}</strong> petani</li>`)}<li><span class="klaster k-na"><span class="klaster-sampel" aria-hidden="true"></span>Tanpa klaster</span><strong>${angka(r.klaster.tanpa, 0)}</strong> petani</li></ul>`;
}

function kotakRingkasan(r, saringLahan) {
  return html`<div class="stat-grid">
${kotakStat({ nilai: angka(r.petani, 0), satuan: 'petani', label: 'didata' })}
${kotakStat({ nilai: angka(r.lahan, 0), satuan: 'bidang lahan', label: saringLahan ? 'sesuai saringan' : 'tercatat', warna: 'soil' })}
${kotakStat({ nilai: angka(r.luasM2 / 10000, r.luasM2 >= 100000 ? 1 : 2), satuan: 'ha', label: `luas total (${angka(r.luasM2, 0)} m²)`, warna: 'gold' })}
</div>
${ringkasanKlaster(r)}`;
}

function daftar(c) {
  const admin = Boolean(c.pengguna.admin);
  const uid = admin ? null : c.pengguna.id;
  const s = saringanGet(c);
  const total = Number(admin ? c.db.nilai('SELECT COUNT(*) FROM petani') : c.db.nilai('SELECT COUNT(*) FROM petani WHERE pengguna_id = ?', uid));
  const aksi = html`<a class="btn" href="/aplikasi/petani/baru">${ikon('petani')}Daftarkan petani</a>${total ? html`<a class="btn btn-secondary" href="/aplikasi/petani/peta${kueri(s)}">${ikon('peta')}Peta</a>` : ''}`;
  if (!total) {
    return c.halaman({
      judul: 'Data petani', aktif: 'petani', remahRoti: [REMAH[0], { nama: 'Data Petani' }], aksi,
      isi: html`${kosong('Belum ada petani yang didata. Catat petani beserta lahannya — klaster potensi A/B/C dihitung otomatis.', html`<a class="btn" href="/aplikasi/petani/baru">${ikon('petani')}Daftarkan petani pertama</a>`)}
${penjelasanKlaster(c)}`
    });
  }
  const rows = P.muatPetani(c.db, c.data, { uid, saringan: s, denganPencatat: admin });
  const r = P.ringkasan(rows, s);
  const totalHal = Math.max(1, Math.ceil(rows.length / PER_HALAMAN));
  const hal = Math.max(1, Math.min(totalHal, Number.parseInt(c.query.get('hal') || '1', 10) || 1));
  const tampil = rows.slice((hal - 1) * PER_HALAMAN, hal * PER_HALAMAN);
  const kolom = [{ label: 'Nama' }, { label: 'Desa / kabupaten' }, { label: 'Provinsi' }, { label: 'Pekerjaan' }, { label: 'Bidang', num: true }, { label: 'Luas total', num: true },
    { label: 'Tanaman utama' }, { label: 'Klaster' }, ...(admin ? [{ label: 'Pencatat' }] : [])];
  const baris = tampil.map((p) => {
    const luasTotal = p.lahan.reduce((x, l) => x + (Number(l.luas_m2) || 0), 0);
    return [
      html`<a href="/aplikasi/petani/${p.id}">${p.nama}</a>${p.kelompok_tani ? html`<br><span class="small muted">${p.kelompok_tani}</span>` : ''}`,
      [p.desa, P.singkatKabupaten(p.kabupaten)].filter(Boolean).join(', ') || '–',
      c.data.namaProvinsi(p.provinsi),
      P.teksPekerjaan(p),
      angka(p.lahan.length, 0),
      p.lahan.length ? html`<span class="tak-putus">${angka(luasTotal / 10000)} ha</span>` : '–',
      p.terluas ? P.namaKomoditas(c.data, p.terluas.komoditas, p.terluas.komoditas_lain) : '–',
      P.lencanaKlaster(p.klaster),
      ...(admin ? [p.pencatat_nama || '–'] : [])
    ];
  });
  const ekspor = `/aplikasi/petani/ekspor.csv${kueri(s)}`;
  c.halaman({
    judul: 'Data petani', aktif: 'petani', remahRoti: [REMAH[0], { nama: 'Data Petani' }], aksi,
    pengantar: admin ? 'Sebagai admin, Anda melihat petani dari semua pencatat.' : null,
    isi: html`${kotakRingkasan(r, P.adaSaringanLahan(s))}
${formSaringan(c, s, { uid })}
<p class="small muted">${angka(rows.length, 0)} petani${adaSaringan(s) ? ' sesuai saringan' : ''}${totalHal > 1 ? ` · halaman ${hal} dari ${totalHal}` : ''}.</p>
${rows.length ? tabel({ responsif: true, kelas: 'data-table tabel-petani', kolom, baris }) : html`<p class="muted">Tidak ada petani yang cocok dengan saringan.</p>`}
${paginasi(hal, totalHal, (h) => `/aplikasi/petani${kueri(s, { hal: h })}`)}
<div class="btn-row"><a class="btn btn-secondary btn-sm" href="${ekspor}" download>${ikon('unduh')}Ekspor CSV</a><a class="btn btn-secondary btn-sm" href="${ekspor}${kueri(s) ? '&' : '?'}excel=1" download>${ikon('unduh')}Excel</a></div>
<p class="small muted">Ekspor berisi satu baris per bidang lahan dengan saringan yang sama, termasuk nomor HP dan email — simpan sebagai data pribadi.</p>
${penjelasanKlaster(c)}`
  });
}

function penjelasanKlaster(c) {
  const metode = c.data.potensi() ? html` <a href="/peta-potensi/metode/#m-aplikasi">Metode lengkap</a>.` : '';
  return html`<details class="faq"><summary>Bagaimana klaster ditentukan?</summary>
<p>Setiap bidang lahan diberi klaster dengan urutan: (1) <strong>uji tanah</strong> lengkap (KTK, KB, P₂O₅ HCl, K₂O HCl, C-organik) → status kesuburan PPT 1995; (2) <strong>klaster provinsi komoditas</strong> dari peta potensi untuk padi, bawang merah, dan cabai; (3) <strong>kesuburan tanah provinsi</strong> (indikatif); selain itu tanpa klaster. Klaster petani = klaster lahan terluasnya. Klaster tidak disimpan, sehingga ikut berubah bila data peta diperbarui.${metode}</p>
</details>`;
}

// ------------------------------------------------------------------ buat / detail / ubah / hapus petani

function baru(c) {
  const remahRoti = [...REMAH, { nama: 'Daftarkan petani' }];
  const aksi = '/aplikasi/petani/baru';
  const tampil = (status, m, g, peringatan = null) => c.halaman({
    status, judul: 'Daftarkan petani', aktif: 'petani', remahRoti,
    pengantar: 'Catat identitas petani dan bidang lahan pertamanya. Klaster potensi lahan dihitung otomatis.',
    isi: formPetani(c, { aksi, m, g, batal: '/aplikasi/petani', tombol: 'Simpan petani', baru: true, peringatan })
  });
  if (c.metode !== 'POST') return tampil(200, { ada_lahan: '1', l_lokasi_sama: '1', l_luas_m2_satuan: 'm2' }, {});
  const b = batasBuat(c, 'petani');
  if (!b.boleh) return tampil(429, { ada_lahan: '1', l_lokasi_sama: '1', l_luas_m2_satuan: 'm2' }, {}, pesanBatas(c, b, 'petani'));
  const hp = validasiPetani(c);
  const adaLahan = centang(c.body.get('ada_lahan'));
  const hl = adaLahan ? validasiLahan(c, hp.nilai) : null;
  const galat = { ...hp.galat, ...(hl ? hl.galat : {}) };
  const mentah = { ...hp.mentah, ...(hl ? hl.mentah : {}), ada_lahan: adaLahan ? '1' : '' };
  if (!adaLahan) Object.assign(mentah, { l_lokasi_sama: '1', l_luas_m2_satuan: 'm2' });
  if (Object.keys(galat).length) return tampil(422, mentah, galat);
  const dup = cariDuplikat(c, hp.nilai, c.pengguna.id);
  if (dup.length && c.body.get('lanjut_duplikat') !== '1') return tampil(409, mentah, {}, peringatanDuplikat(dup));
  let idLahan = null;
  const id = c.db.tx(() => {
    const pid = c.db.sisip('petani', { ...hp.nilai, pengguna_id: c.pengguna.id });
    if (hl) idLahan = c.db.sisip('petani_lahan', { ...dataLahan(hl.nilai), petani_id: pid });
    return pid;
  });
  catatKejadian(c.db, b.kunci);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'petani-buat', objek: 'petani', objekId: id, ip: c.ip });
  if (idLahan) catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'lahan-petani-buat', objek: 'petani_lahan', objekId: idLahan, ip: c.ip });
  return c.alihkan(`/aplikasi/petani/${id}`, { t: 'ok', m: hl ? 'Data petani dan lahannya disimpan. Klaster lahan tampil di bawah.' : 'Data petani disimpan. Tambahkan lahannya bila ada.' });
}

function rincianLahan(c, l, i) {
  const k = l.k;
  const uji = UJI.filter(([id]) => Number.isFinite(l[id]));
  const ks = k.kesuburan;
  const kriteria = c.data.kriteria();
  const kelasUji = (id) => (kriteria ? kelasParameter(kriteria, id === 'ph' ? 'ph_h2o' : id, l[id]) : null);
  const tanah = l.jenis_tanah ? (c.data.tanah(l.jenis_tanah) || { nama: l.jenis_tanah }) : null;
  const koordinat = Number.isFinite(l.lat) && Number.isFinite(l.lng);
  const lat = koordinat ? nilaiKoordinat(l.lat) : '';
  const lng = koordinat ? nilaiKoordinat(l.lng) : '';
  let statusTeks = null;
  if (ks && ks.status) statusTeks = html`<strong>${P.LABEL_STATUS[ks.status]}</strong>${ks.aturan ? ` — aturan ${ks.aturan.no}: ${ks.aturan.teks}` : ''}`;
  else if (ks && ks.alasan === 'kurang') statusTeks = `Belum lengkap — isi juga ${ks.kurangLabel.join(', ')}.`;
  else if (ks && ks.alasan) statusTeks = 'Belum dapat dihitung (tabel aturan atau kriteria belum tersedia).';
  return html`<details class="faq rincian-lahan"><summary>Rincian ${namaBidang(l, i)}</summary>
${faktaGrid([
    ['Jenis lahan', label(JENIS_LAHAN, l.jenis_lahan)],
    ['Jenis tanah', tanah ? (tanah.halaman ? html`<a href="${tanah.halaman}">${tanah.nama}</a>` : tanah.nama) : null],
    ['Tanaman lain', P.daftarTanamanLain(c.data, l.komoditas_lain).join(', ') || null],
    ['Koordinat', koordinat ? html`${lat}, ${lng} · <a href="https://www.openstreetmap.org/?mlat=${lat}&amp;mlon=${lng}#map=17/${lat}/${lng}" rel="noopener noreferrer">OpenStreetMap</a>` : null],
    ['Klaster', html`${P.lencanaKlaster(k.klaster)}${k.sumber ? html`<span class="klaster-sumber">${k.sumber}</span>` : ''}`],
    ['Status kesuburan (PPT 1995)', statusTeks],
    ...uji.map(([id, lbl, satuan]) => [lbl, `${angka(l[id], 6)}${satuan ? ` ${satuan}` : ''}${kelasUji(id) ? ` · ${kelasUji(id)}` : ''}`]),
    ['Dicatat', waktuWib(l.dibuat)]
  ])}
${l.catatan ? html`<p class="catatan-teks">${l.catatan}</p>` : ''}
</details>`;
}

function petaLokasi(c, p, lahan) {
  const geo = c.data.petaProvinsi();
  const titik = lahan.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng));
  if (!geo || !titik.length) return '';
  const kotak = gabungKotak(titik.map((l) => { const [x, y] = proyeksikan(geo, l.lat, l.lng); return [x, y, x, y]; }));
  const sorot = new Map();
  for (const slug of new Set([p.provinsi, ...titik.map((l) => l.provinsi)])) sorot.set(slug, { kelas: 'sorot', label: c.data.namaProvinsi(slug) });
  const svg = svgPeta(geo, {
    id: `peta-petani-${p.id}`, judul: `Lokasi ${titik.length} bidang lahan`,
    deskripsi: titik.map((l) => `${l.label}: ${teksKlaster(l.k.klaster)}`).join('; '),
    provinsi: sorot, kelasLain: 'redup', fokus: kotak,
    titik: titik.map((l) => ({ lat: l.lat, lng: l.lng, kelas: kelasKlaster(l.k.klaster), judul: `${l.label} — ${teksKlaster(l.k.klaster)}` }))
  });
  return html`<figure class="peta-app peta-lokasi-app">${svg}<figcaption>${legendaTitik(titik.map((l) => l.k.klaster))}${geo.atribusi ? html`<p class="peta-atribusi">${geo.atribusi}</p>` : ''}</figcaption></figure>`;
}

function legendaTitik(klasterTitik) {
  const n = { A: 0, B: 0, C: 0, tanpa: 0 };
  for (const k of klasterTitik) n[P.KLASTER.includes(k) ? k : 'tanpa']++;
  const item = [...P.KLASTER.map((k) => [kelasKlaster(k), P.LABEL_KLASTER[k], n[k]]), ['k-na', 'Tanpa klaster', n.tanpa]].filter(([, , x]) => x > 0);
  return html`<ul class="peta-legenda-app">${item.map(([kls, lbl, x]) => html`<li><span class="titik-sampel ${kls}" aria-hidden="true"></span>${lbl} <span class="muted">(${x} bidang)</span></li>`)}</ul>`;
}

function detail(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  const ctx = P.konteksKlaster(c.data);
  const lahan = c.db.all('SELECT * FROM petani_lahan WHERE petani_id = ? ORDER BY id', p.id).map((l, i) => ({ ...l, label: namaBidang(l, i), k: P.klasterLahan(l, ctx) }));
  const terluas = P.lahanTerluas(lahan);
  const klaster = terluas ? terluas.k.klaster : null;
  const pencatat = c.pengguna.admin && p.pengguna_id !== c.pengguna.id ? c.db.get('SELECT nama, email FROM pengguna WHERE id = ?', p.pengguna_id) : null;
  const totalLuas = lahan.reduce((x, l) => x + l.luas_m2, 0);
  // Tautan potensi menuju provinsi yang menjadi sumber klaster (lahan terluas), bukan selalu provinsi alamat petani.
  const provSumber = terluas && terluas.k && ['komoditas', 'kesuburan'].includes(terluas.k.jenis) && terluas.provinsi ? terluas.provinsi : p.provinsi;
  const potensiProv = c.data.potensi() && c.data.provinsi(provSumber) ? `/peta-potensi/provinsi/${provSumber}/` : null;

  const kepalaKlaster = html`<div class="klaster-petani box">
<p class="klaster-petani-utama"><span class="muted">Klaster petani</span> ${P.lencanaKlaster(klaster)}</p>
<p class="small muted">${terluas
    ? html`Dari lahan terluas: ${terluas.label}, ${luas(terluas.luas_m2)}.${terluas.k.sumber ? html` Sumber: ${terluas.k.sumber}.` : ' Belum ada data uji tanah, peta potensi, atau kesuburan provinsi untuk lahan ini.'}`
    : 'Belum ada lahan — tambahkan lahan agar klaster dapat dihitung.'}${potensiProv ? html` <a href="${potensiProv}">Potensi ${c.data.namaProvinsi(provSumber)}</a>.` : ''}</p>
</div>`;

  const info = faktaGrid([
    ['Alamat', P.alamatLengkap(p, c.data) || null],
    ['Nomor HP', p.telepon ? html`<a href="${telUri(p.telepon)}">${P.formatTelepon(p.telepon)}</a>` : null],
    ['Email', p.email ? html`<a href="${mailtoUri(p.email)}">${p.email}</a>` : null],
    ['Pekerjaan', P.teksPekerjaan(p)],
    ['Kelompok tani', p.kelompok_tani],
    ['Lahan', lahan.length ? `${lahan.length} bidang · ${luas(totalLuas)}` : 'Belum ada'],
    ['Persetujuan', `Diberikan (dicatat ${tglPendek(p.dibuat)})`],
    ['Pencatat', pencatat ? `${pencatat.nama} (${pencatat.email})` : null],
    ['Diperbarui', waktuWib(p.diperbarui)]
  ]);

  const tabelLahan = lahan.length ? tabel({
    responsif: true, kelas: 'data-table tabel-petani',
    kolom: [{ label: 'Lahan' }, { label: 'Luas', num: true }, { label: 'Jenis tanaman' }, { label: 'Kepemilikan lahan' }, { label: 'Status kepemilikan' }, { label: 'Lokasi' }, { label: 'Klaster' }, { label: '' }],
    baris: lahan.map((l) => [
      html`${l.label}${l === terluas && lahan.length > 1 ? html`<br><span class="small muted">terluas</span>` : ''}`,
      luasSel(l.luas_m2),
      P.namaKomoditas(c.data, l.komoditas, l.komoditas_lain),
      label(KEPEMILIKAN_LAHAN, l.kepemilikan),
      label(STATUS_KEPEMILIKAN, l.status_kepemilikan),
      html`${P.lokasiLahan(l, c.data, { singkat: true }) || '–'}${Number.isFinite(l.lat) ? html`<br><span class="small muted">${nilaiKoordinat(l.lat)}, ${nilaiKoordinat(l.lng)}</span>` : ''}`,
      html`${P.lencanaKlaster(l.k.klaster)}${l.k.sumber ? html`<span class="klaster-sumber">${l.k.sumber}</span>` : ''}`,
      html`<span class="actions"><a class="btn btn-sm btn-secondary" href="/aplikasi/petani/${p.id}/lahan/${l.id}/ubah">Ubah<span class="visually-hidden"> ${l.label}</span></a><a class="btn btn-sm btn-ghost" href="/aplikasi/petani/${p.id}/lahan/${l.id}/hapus">Hapus<span class="visually-hidden"> ${l.label}</span></a></span>`
    ])
  }) : html`<p class="muted">Belum ada lahan yang dicatat untuk petani ini.</p>`;

  c.halaman({
    judul: p.nama, judulDokumen: 'Detail petani', aktif: 'petani', remahRoti: [...REMAH, { nama: p.nama }],
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/petani/${p.id}/ubah">Ubah</a><a class="btn btn-sm btn-ghost" href="/aplikasi/petani/${p.id}/hapus">Hapus</a>`,
    isi: html`${kepalaKlaster}${info}
${p.catatan ? html`<div class="box catatan-teks"><h2 class="h-kecil">Catatan</h2><p>${p.catatan}</p></div>` : ''}
<section id="lahan" aria-labelledby="h-lahan"><div class="section-title"><h2 id="h-lahan">Lahan</h2><a class="btn btn-sm" href="/aplikasi/petani/${p.id}/lahan/baru">${ikon('luas')}Tambah lahan</a></div>
${tabelLahan}
${petaLokasi(c, p, lahan)}
${lahan.map((l, i) => rincianLahan(c, l, i))}
</section>
${penjelasanKlaster(c)}`
  });
}

function ubah(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  const remahRoti = [...REMAH, { nama: p.nama, url: `/aplikasi/petani/${p.id}` }, { nama: 'Ubah' }];
  const aksi = `/aplikasi/petani/${p.id}/ubah`;
  const batal = `/aplikasi/petani/${p.id}`;
  const tampil = (status, m, g, peringatan = null) => c.halaman({ status, judul: 'Ubah data petani', aktif: 'petani', remahRoti, isi: formPetani(c, { aksi, m, g, batal, tombol: 'Simpan perubahan', peringatan }) });
  if (c.metode !== 'POST') return tampil(200, nilaiFormPetani(p), {});
  const h = validasiPetani(c, p);
  if (!h.sah) return tampil(422, h.mentah, h.galat);
  const dup = cariDuplikat(c, h.nilai, p.pengguna_id, p.id);
  if (dup.length && c.body.get('lanjut_duplikat') !== '1') return tampil(409, h.mentah, {}, peringatanDuplikat(dup));
  const n = h.nilai;
  const lama = LOKASI.map((k) => p[k] ?? null);
  const baruLok = LOKASI.map((k) => n[k] ?? null);
  c.db.tx(() => {
    perbaruiPetaniMilik(c.db, 'petani', p.id, c.pengguna, n);
    // Lahan yang lokasinya sama dengan alamat lama ("sama dengan alamat petani") ikut pindah.
    if (lama.some((v, i) => v !== baruLok[i])) {
      c.db.run(`UPDATE petani_lahan SET provinsi = ?, kabupaten_kode = ?, kabupaten = ?, kecamatan = ?, desa = ?, diperbarui = ?
        WHERE petani_id = ? AND provinsi IS ? AND kabupaten_kode IS ? AND kabupaten IS ? AND kecamatan IS ? AND desa IS ?`, ...baruLok, sekarang(), p.id, ...lama);
    }
  });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'petani-ubah', objek: 'petani', objekId: p.id, ip: c.ip });
  return c.alihkan(`/aplikasi/petani/${p.id}`, { t: 'ok', m: 'Perubahan data petani disimpan.' });
}

function hapus(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  if (c.metode === 'POST') {
    hapusPetaniMilik(c.db, 'petani', p.id, c.pengguna); // ON DELETE CASCADE: bidang lahannya ikut terhapus
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'petani-hapus', objek: 'petani', objekId: p.id, ip: c.ip });
    return c.alihkan('/aplikasi/petani', { t: 'ok', m: 'Data petani beserta lahannya telah dihapus.' });
  }
  const n = Number(c.db.nilai('SELECT COUNT(*) FROM petani_lahan WHERE petani_id = ?', p.id));
  c.halaman({
    judul: 'Hapus data petani', aktif: 'petani', remahRoti: [...REMAH, { nama: p.nama, url: `/aplikasi/petani/${p.id}` }, { nama: 'Hapus' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus data “${p.nama}”?</p>
<p>Data petani ini beserta <strong>${n}</strong> bidang lahannya akan dihapus permanen. Lakukan ini juga bila petani meminta datanya dihapus.</p></div>
${formulir(c, { aksi: `/aplikasi/petani/${p.id}/hapus`, tombol: 'Ya, hapus data petani', tombolKelas: 'btn btn-danger', batal: `/aplikasi/petani/${p.id}`, isi: html`` })}`
  });
}

// ------------------------------------------------------------------ bidang lahan

function lahanBaru(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  const remahRoti = [...REMAH, { nama: p.nama, url: `/aplikasi/petani/${p.id}` }, { nama: 'Tambah lahan' }];
  const aksi = `/aplikasi/petani/${p.id}/lahan/baru`;
  const batal = `/aplikasi/petani/${p.id}#lahan`;
  const awal = { l_lokasi_sama: '1', l_luas_m2_satuan: 'm2' };
  const tampil = (status, m, g, pesan = '') => c.halaman({ status, judul: 'Tambah lahan', aktif: 'petani', remahRoti, pengantar: `Petani: ${p.nama}`, isi: html`${pesan}${formLahan(c, { aksi, m, g, batal, tombol: 'Simpan lahan', petani: p })}` });
  if (c.metode !== 'POST') return tampil(200, awal, {});
  const b = batasBuat(c, 'lahan');
  if (!b.boleh) return tampil(429, awal, {}, pesanBatas(c, b, 'bidang lahan'));
  const h = validasiLahan(c, p);
  if (!h.sah) return tampil(422, h.mentah, h.galat);
  const id = c.db.sisip('petani_lahan', { ...dataLahan(h.nilai), petani_id: p.id });
  catatKejadian(c.db, b.kunci);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'lahan-petani-buat', objek: 'petani_lahan', objekId: id, ip: c.ip });
  return c.alihkan(`/aplikasi/petani/${p.id}#lahan`, { t: 'ok', m: 'Lahan disimpan.' });
}

function lahanUbah(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  const l = lahanPetaniMilik(c.db, p.id, c.params.lahan_id, c.pengguna);
  const remahRoti = [...REMAH, { nama: p.nama, url: `/aplikasi/petani/${p.id}` }, { nama: 'Ubah lahan' }];
  const aksi = `/aplikasi/petani/${p.id}/lahan/${l.id}/ubah`;
  const batal = `/aplikasi/petani/${p.id}#lahan`;
  const tampil = (status, m, g) => c.halaman({ status, judul: 'Ubah lahan', aktif: 'petani', remahRoti, pengantar: `Petani: ${p.nama}`, isi: formLahan(c, { aksi, m, g, batal, tombol: 'Simpan perubahan', petani: p }) });
  if (c.metode !== 'POST') return tampil(200, nilaiFormLahan(c, l, p), {});
  const h = validasiLahan(c, p, l);
  if (!h.sah) return tampil(422, h.mentah, h.galat);
  perbaruiPetaniMilik(c.db, 'petani_lahan', l.id, c.pengguna, dataLahan(h.nilai), { petaniId: p.id });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'lahan-petani-ubah', objek: 'petani_lahan', objekId: l.id, ip: c.ip });
  return c.alihkan(`/aplikasi/petani/${p.id}#lahan`, { t: 'ok', m: 'Perubahan lahan disimpan.' });
}

function lahanHapus(c) {
  const p = petaniMilik(c.db, c.params.id, c.pengguna);
  const l = lahanPetaniMilik(c.db, p.id, c.params.lahan_id, c.pengguna);
  if (c.metode === 'POST') {
    hapusPetaniMilik(c.db, 'petani_lahan', l.id, c.pengguna, { petaniId: p.id });
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'lahan-petani-hapus', objek: 'petani_lahan', objekId: l.id, ip: c.ip });
    return c.alihkan(`/aplikasi/petani/${p.id}#lahan`, { t: 'ok', m: 'Lahan dihapus.' });
  }
  c.halaman({
    judul: 'Hapus lahan', aktif: 'petani', remahRoti: [...REMAH, { nama: p.nama, url: `/aplikasi/petani/${p.id}` }, { nama: 'Hapus lahan' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus lahan “${l.nama || 'tanpa nama'}” (${luas(l.luas_m2)})?</p><p>Bidang lahan milik ${p.nama} ini akan dihapus permanen.</p></div>
${formulir(c, { aksi: `/aplikasi/petani/${p.id}/lahan/${l.id}/hapus`, tombol: 'Ya, hapus lahan', tombolKelas: 'btn btn-danger', batal: `/aplikasi/petani/${p.id}#lahan`, isi: html`` })}`
  });
}

// ------------------------------------------------------------------ ekspor CSV

function ekspor(c) {
  const admin = Boolean(c.pengguna.admin);
  const s = saringanGet(c);
  const rows = P.muatPetani(c.db, c.data, { uid: admin ? null : c.pengguna.id, saringan: s, denganPencatat: admin });
  const baris = P.barisEkspor(rows, c.data, { saringan: s, admin });
  const kolom = [...P.KOLOM_EKSPOR, ...(admin ? ['pencatat'] : []), 'dibuat', 'diperbarui'];
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ekspor-petani', objek: 'petani', objekId: null, ip: c.ip });
  const excel = c.query.get('excel') === '1';
  c.unduh(`serum78-petani-${new Date().toISOString().slice(0, 10)}${excel ? '-excel' : ''}.csv`, 'text/csv; charset=utf-8', keCsv(kolom.map((id) => ({ id, label: id })), baris, { excel }));
}

// ------------------------------------------------------------------ peta

const KELAS_JUMLAH = [[100, 'pj-4', '≥ 100'], [20, 'pj-3', '20–99'], [5, 'pj-2', '5–19'], [1, 'pj-1', '1–4']];
const kelasJumlah = (n) => (KELAS_JUMLAH.find(([min]) => n >= min) || [0, 'pj-0'])[1];

function peta(c) {
  const admin = Boolean(c.pengguna.admin);
  const s = saringanGet(c);
  const rows = P.muatPetani(c.db, c.data, { uid: admin ? null : c.pengguna.id, saringan: s, denganPencatat: false });
  const geo = c.data.petaProvinsi();
  const nasional = c.query.get('skala') === 'nasional';
  const perProv = new Map();
  const titik = [];
  for (const p of rows) {
    if (!perProv.has(p.provinsi)) perProv.set(p.provinsi, { petani: 0, lahan: 0, luas: 0, A: 0, B: 0, C: 0, tanpa: 0, titik: 0 });
    const a = perProv.get(p.provinsi);
    a.petani++;
    a[p.klaster || 'tanpa']++;
    P.bidangTerpilih(p, s).forEach((l) => {
      a.lahan++;
      a.luas += Number(l.luas_m2) || 0;
      if (Number.isFinite(l.lat) && Number.isFinite(l.lng)) {
        a.titik++;
        titik.push({ lat: l.lat, lng: l.lng, klaster: l.k.klaster, kelas: kelasKlaster(l.k.klaster), judul: `${p.nama} · ${l.nama || 'bidang lahan'} — ${teksKlaster(l.k.klaster)}` });
      }
    });
  }
  const urut = [...perProv.entries()].sort((x, y) => y[1].petani - x[1].petani || c.data.namaProvinsi(x[0]).localeCompare(c.data.namaProvinsi(y[0]), 'id'));
  let gambar = html`<p class="callout note">Peta belum tersedia karena data batas provinsi (<code>/data/peta-provinsi.json</code>) belum ada. Ringkasan per provinsi tetap tampil di bawah.</p>`;
  if (geo) {
    const provinsi = new Map(urut.map(([slug, a]) => [slug, { kelas: kelasJumlah(a.petani), tautan: `/aplikasi/petani${kueri({ ...s, provinsi: slug, kabupaten: '' })}`, label: `${c.data.namaProvinsi(slug)}: ${a.petani} petani, ${a.lahan} bidang` }]));
    const kotakProv = geo.provinsi.filter((g) => perProv.has(g.slug)).map((g) => g.bbox);
    const kotakTitik = titik.map((t) => { const [x, y] = proyeksikan(geo, t.lat, t.lng); return [x, y, x, y]; });
    const fokus = nasional ? null : gabungKotak([...kotakProv, ...kotakTitik]);
    const svg = svgPeta(geo, {
      id: 'peta-petani', peran: 'group', judul: `Sebaran ${rows.length} petani per provinsi`,
      deskripsi: urut.length ? urut.map(([slug, a]) => `${c.data.namaProvinsi(slug)} ${a.petani} petani`).join('; ') : 'Belum ada petani.',
      provinsi, kelasLain: 'pj-0', titik, fokus
    });
    const nKelas = (kls) => urut.filter(([, a]) => kelasJumlah(a.petani) === kls).length;
    const legendaJumlah = html`<ul class="peta-legenda-app" aria-label="Jumlah petani per provinsi">${KELAS_JUMLAH.slice().reverse().map(([, kls, teks]) => html`<li><span class="isi-sampel ${kls}" aria-hidden="true"></span>${teks} petani <span class="muted">(${nKelas(kls)} provinsi)</span></li>`)}<li><span class="isi-sampel pj-0" aria-hidden="true"></span>Belum ada</li></ul>`;
    gambar = html`<figure class="peta-app">${svg}<figcaption>${legendaJumlah}${titik.length ? legendaTitik(titik.map((t) => t.klaster)) : ''}
<p class="small muted">Titik = bidang lahan berkoordinat (${titik.length} titik). Pilih provinsi untuk melihat daftar petaninya. ${fokus ? html`<a href="/aplikasi/petani/peta${kueri(s, { skala: 'nasional' })}">Tampilkan seluruh Indonesia</a>` : (rows.length ? html`<a href="/aplikasi/petani/peta${kueri(s)}">Perbesar ke wilayah data</a>` : '')}</p>
${geo.atribusi ? html`<p class="peta-atribusi">${geo.atribusi}</p>` : ''}</figcaption></figure>`;
  }
  const jumlah = urut.reduce((t, [, a]) => { for (const k of Object.keys(t)) t[k] += a[k]; return t; }, { petani: 0, lahan: 0, luas: 0, A: 0, B: 0, C: 0, tanpa: 0, titik: 0 });
  const tabelProv = urut.length ? tabel({
    responsif: true, kepalaBaris: true, caption: 'Petani per provinsi dan klaster', kelas: 'data-table tabel-petani',
    kolom: [{ label: 'Provinsi' }, { label: 'Petani', num: true }, { label: 'Bidang', num: true }, { label: 'Luas (ha)', num: true }, { label: 'Klaster A', num: true }, { label: 'Klaster B', num: true }, { label: 'Klaster C', num: true }, { label: 'Tanpa klaster', num: true }, { label: 'Berkoordinat', num: true }],
    baris: urut.map(([slug, a]) => [html`<a href="/aplikasi/petani${kueri({ ...s, provinsi: slug, kabupaten: '' })}">${c.data.namaProvinsi(slug)}</a>`, angka(a.petani, 0), angka(a.lahan, 0), angka(a.luas / 10000, 2), angka(a.A, 0), angka(a.B, 0), angka(a.C, 0), angka(a.tanpa, 0), angka(a.titik, 0)]),
    kaki: ['Jumlah', angka(jumlah.petani, 0), angka(jumlah.lahan, 0), angka(jumlah.luas / 10000, 2), angka(jumlah.A, 0), angka(jumlah.B, 0), angka(jumlah.C, 0), angka(jumlah.tanpa, 0), angka(jumlah.titik, 0)]
  }) : html`<p class="muted">Belum ada petani${adaSaringan(s) ? ' yang cocok dengan saringan' : ''}.</p>`;
  c.halaman({
    judul: 'Peta petani & lahan', aktif: 'petani', remahRoti: [...REMAH, { nama: 'Peta' }],
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/petani${kueri(s)}">Daftar petani</a>`,
    pengantar: admin ? 'Sebaran petani dari semua pencatat.' : 'Sebaran petani yang Anda data, per provinsi alamat petani.',
    isi: html`${formSaringan(c, s, { tujuan: 'peta', uid: admin ? null : c.pengguna.id })}${gambar}${tabelProv}${penjelasanKlaster(c)}`
  });
}

export function daftarkan(r) {
  r.get('/aplikasi/petani', daftar);
  r.post('/aplikasi/petani/saring', saring);
  r.form('/aplikasi/petani/baru', baru);
  r.get('/aplikasi/petani/ekspor.csv', ekspor);
  r.get('/aplikasi/petani/peta', peta);
  r.get('/aplikasi/petani/:id', detail);
  r.form('/aplikasi/petani/:id/ubah', ubah);
  r.form('/aplikasi/petani/:id/hapus', hapus);
  r.form('/aplikasi/petani/:id/lahan/baru', lahanBaru);
  r.form('/aplikasi/petani/:id/lahan/:lahan_id/ubah', lahanUbah);
  r.form('/aplikasi/petani/:id/lahan/:lahan_id/hapus', lahanHapus);
}
