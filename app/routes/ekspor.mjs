// Ekspor data milik pengguna: CSV per tabel (UTF-8 BOM; ?excel=1 → ";" + koma desimal) dan semua.json.
import { html } from '../lib/html.mjs';
import { keCsv } from '../lib/csv.mjs';
import { PARAM_UJI, catatAudit } from '../lib/db.mjs';
import { GalatHttp } from '../lib/http.mjs';
import { ikon, tabel } from '../lib/tampilan.mjs';
import { musimDenganRingkasan } from './laporan.mjs';

const KOLOM_LAHAN = ['id', 'nama', 'luas_m2', 'jenis_lahan', 'jenis_tanah', 'kepemilikan', 'ketinggian_mdpl', 'lat', 'lng', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'sumber_air', 'catatan', 'dibuat', 'diperbarui'];
const KOLOM_UJI = ['id', 'lahan_id', 'lahan_nama', 'tanggal', 'metode', 'laboratorium', ...PARAM_UJI, 'tekstur', 'pasir', 'debu', 'liat', 'catatan', 'dibuat', 'diperbarui'];
const KOLOM_MUSIM = ['id', 'lahan_id', 'lahan_nama', 'komoditas', 'komoditas_label', 'varietas', 'musim', 'tanggal_semai', 'tanggal_tanam', 'tanggal_panen_rencana', 'luas_tanam_m2', 'pola_tanam', 'jarak_tanam', 'jumlah_bibit', 'sumber_benih', 'status', 'bagikan_riset', 'catatan', 'dibuat', 'diperbarui'];
const KOLOM_RINGKAS = ['total_biaya_rp', 'total_hok', 'produksi_kg', 'luas_panen_m2', 'produktivitas_t_ha', 'setara_gkg_kg', 'penerimaan_rp', 'keuntungan_rp', 'rc', 'bep_harga_rp_kg', 'bep_produksi_kg'];
const KOLOM_KEGIATAN = ['id', 'musim_id', 'komoditas_label', 'lahan_nama', 'tanggal', 'jenis', 'uraian', 'bahan', 'jumlah', 'satuan', 'biaya_rp', 'tenaga_kerja_hok', 'catatan', 'dibuat', 'diperbarui'];
const KOLOM_OPT = ['id', 'musim_id', 'komoditas_label', 'lahan_nama', 'tanggal', 'jenis_opt', 'nama_opt', 'intensitas_persen', 'luas_serangan_m2', 'tindakan', 'catatan', 'dibuat', 'diperbarui'];
const KOLOM_PANEN = ['id', 'musim_id', 'komoditas_label', 'lahan_nama', 'tanggal', 'luas_panen_m2', 'hasil_kg', 'bentuk_hasil', 'kadar_air_persen', 'ubinan_luas_m2', 'ubinan_kg', 'harga_per_kg', 'terjual_kg', 'pembeli', 'catatan', 'dibuat', 'diperbarui'];

const pilih = (alias, kolom) => kolom.map((k) => (k === 'lahan_nama' ? 'l.nama AS lahan_nama' : k === 'komoditas_label' && alias !== 'm' ? 'm.komoditas_label AS komoditas_label' : `${alias}.${k}`)).join(', ');

/** Definisi ekspor per tabel (data hanya milik `uid`). */
export const EKSPOR = {
  lahan: { judul: 'Lahan', kolom: KOLOM_LAHAN, ambil: (db, uid) => db.all(`SELECT ${pilih('l', KOLOM_LAHAN)} FROM lahan l WHERE l.pengguna_id = ? ORDER BY l.id`, uid) },
  'uji-tanah': { judul: 'Uji tanah', kolom: KOLOM_UJI, ambil: (db, uid) => db.all(`SELECT ${pilih('u', KOLOM_UJI)} FROM uji_tanah u JOIN lahan l ON l.id = u.lahan_id WHERE l.pengguna_id = ? ORDER BY u.id`, uid) },
  musim: {
    judul: 'Musim tanam (+ ringkasan analisis)', kolom: [...KOLOM_MUSIM, ...KOLOM_RINGKAS],
    ambil: (db, uid) => musimDenganRingkasan(db, uid).sort((a, b) => a.musim.id - b.musim.id).map(({ musim: m, ringkas: r }) => ({
      ...Object.fromEntries(KOLOM_MUSIM.map((k) => [k, m[k]])),
      total_biaya_rp: r.totalBiaya, total_hok: r.totalHok, produksi_kg: r.produksiKg, luas_panen_m2: r.luasPanenM2,
      produktivitas_t_ha: r.produktivitasTHa !== null ? Math.round(r.produktivitasTHa * 1000) / 1000 : null,
      setara_gkg_kg: r.gkg ? Math.round(r.gkg.kg * 100) / 100 : null, penerimaan_rp: r.penerimaan, keuntungan_rp: r.keuntungan,
      rc: r.rc !== null ? Math.round(r.rc * 1000) / 1000 : null, bep_harga_rp_kg: r.bepHarga !== null ? Math.round(r.bepHarga * 100) / 100 : null,
      bep_produksi_kg: r.bepProduksi !== null ? Math.round(r.bepProduksi * 100) / 100 : null
    }))
  },
  kegiatan: { judul: 'Kegiatan & biaya', kolom: KOLOM_KEGIATAN, ambil: (db, uid) => db.all(`SELECT ${pilih('k', KOLOM_KEGIATAN)} FROM kegiatan k JOIN musim_tanam m ON m.id = k.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? ORDER BY k.id`, uid) },
  opt: { judul: 'Pengamatan OPT', kolom: KOLOM_OPT, ambil: (db, uid) => db.all(`SELECT ${pilih('o', KOLOM_OPT)} FROM pengamatan_opt o JOIN musim_tanam m ON m.id = o.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? ORDER BY o.id`, uid) },
  panen: { judul: 'Panen', kolom: KOLOM_PANEN, ambil: (db, uid) => db.all(`SELECT ${pilih('p', KOLOM_PANEN)} FROM panen p JOIN musim_tanam m ON m.id = p.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? ORDER BY p.id`, uid) }
};

const ALIAS = { uji_tanah: 'uji-tanah', musim_tanam: 'musim', pengamatan_opt: 'opt', 'musim-tanam': 'musim' };
const tanggalBerkas = () => new Date().toISOString().slice(0, 10);

/** Baris "Data petani" di halaman ekspor: CSV per bidang lahan dari modul pendataan petani. */
function barisPetani(c) {
  const n = c.db.get(`SELECT (SELECT COUNT(*) FROM petani WHERE pengguna_id = ?) AS petani,
    (SELECT COUNT(*) FROM petani_lahan l JOIN petani p ON p.id = l.petani_id WHERE p.pengguna_id = ?) AS lahan`, c.pengguna.id, c.pengguna.id);
  return ['Data petani & lahannya', `${n.petani} petani · ${n.lahan} bidang`, html`<span class="actions"><a class="btn btn-sm btn-secondary" href="/aplikasi/petani/ekspor.csv" download>CSV</a><a class="btn btn-sm btn-secondary" href="/aplikasi/petani/ekspor.csv?excel=1" download>Excel</a></span>`];
}

function halaman(c) {
  const uid = c.pengguna.id;
  const baris = Object.entries(EKSPOR).map(([kunci, def]) => {
    const n = def.ambil(c.db, uid).length;
    return [def.judul, String(n), html`<span class="actions"><a class="btn btn-sm btn-secondary" href="/aplikasi/ekspor/${kunci}.csv" download>CSV</a><a class="btn btn-sm btn-secondary" href="/aplikasi/ekspor/${kunci}.csv?excel=1" download>Excel</a></span>`];
  });
  c.halaman({
    judul: 'Ekspor data', aktif: 'ekspor',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Ekspor data' }],
    isi: html`<p>Unduh semua data milik Anda. <strong>CSV</strong> memakai koma dan titik desimal (standar, untuk R/Python/SPSS). <strong>Excel</strong> memakai titik koma dan koma desimal agar langsung terbaca di Excel berbahasa Indonesia.</p>
${tabel({ kolom: [{ label: 'Data' }, { label: 'Baris', num: true }, { label: 'Unduh' }], baris: [...baris, barisPetani(c)], kepalaBaris: true })}
<div class="btn-row"><a class="btn" href="/aplikasi/ekspor/semua.json" download>${ikon('unduh')}Semua data (JSON)</a></div>
<p class="small muted">Berkas JSON berisi profil, lahan, uji tanah, musim tanam, kegiatan, pengamatan OPT, panen, dan petani yang Anda data dalam satu struktur bersarang — cocok sebagai cadangan pribadi. Data petani memuat nomor HP dan email: simpan sebagai data pribadi.</p>`
  });
}

function csv(c) {
  // Object.hasOwn: "__proto__", "constructor", dll. tidak boleh mengambil properti prototipe.
  const t = c.params.tabel;
  const nama = Object.hasOwn(ALIAS, t) ? ALIAS[t] : t;
  const def = Object.hasOwn(EKSPOR, nama) ? EKSPOR[nama] : null;
  if (!def) throw new GalatHttp(404, 'Tabel ekspor tidak dikenal.');
  const excel = c.query.get('excel') === '1';
  const baris = def.ambil(c.db, c.pengguna.id);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ekspor', objek: nama, objekId: null, ip: c.ip });
  c.unduh(`serum78-${nama}-${tanggalBerkas()}${excel ? '-excel' : ''}.csv`, 'text/csv; charset=utf-8', keCsv(def.kolom.map((id) => ({ id, label: id })), baris, { excel }));
}

/** Seluruh data pengguna dalam struktur bersarang. */
export function dataLengkap(db, uid) {
  const p = db.get('SELECT id, email, nama, peran, profesi, instansi, provinsi, kabupaten, telepon, dibuat, diperbarui, terakhir_masuk FROM pengguna WHERE id = ?', uid);
  const lahan = db.all('SELECT * FROM lahan WHERE pengguna_id = ? ORDER BY id', uid);
  const idLahan = lahan.map((l) => l.id);
  const uji = db.all('SELECT u.* FROM uji_tanah u JOIN lahan l ON l.id = u.lahan_id WHERE l.pengguna_id = ? ORDER BY u.id', uid);
  const musim = db.all('SELECT m.* FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? ORDER BY m.id', uid);
  const anak = (tabelSql) => db.all(`SELECT x.* FROM ${tabelSql} x JOIN musim_tanam m ON m.id = x.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ? ORDER BY x.id`, uid);
  const kegiatan = anak('kegiatan');
  const opt = anak('pengamatan_opt');
  const panen = anak('panen');
  const petani = db.all('SELECT * FROM petani WHERE pengguna_id = ? ORDER BY id', uid);
  const lahanPetani = db.all('SELECT l.* FROM petani_lahan l JOIN petani p ON p.id = l.petani_id WHERE p.pengguna_id = ? ORDER BY l.id', uid);
  const polos = (o) => ({ ...o });
  return {
    diekspor: new Date().toISOString(),
    sumber: 'Serum78 — aplikasi pendataan usaha tani',
    pengguna: polos(p),
    lahan: idLahan.map((id) => {
      const l = polos(lahan.find((x) => x.id === id));
      delete l.pengguna_id;
      l.uji_tanah = uji.filter((u) => u.lahan_id === id).map(polos);
      l.musim_tanam = musim.filter((m) => m.lahan_id === id).map((m) => ({
        ...polos(m),
        kegiatan: kegiatan.filter((k) => k.musim_id === m.id).map(polos),
        pengamatan_opt: opt.filter((o) => o.musim_id === m.id).map(polos),
        panen: panen.filter((x) => x.musim_id === m.id).map(polos)
      }));
      return l;
    }),
    // Petani yang dicatat pengguna ini (pendataan petani), beserta bidang lahannya.
    petani: petani.map((p) => {
      const o = polos(p);
      delete o.pengguna_id;
      o.lahan = lahanPetani.filter((l) => l.petani_id === p.id).map(polos);
      return o;
    })
  };
}

function json(c) {
  const data = dataLengkap(c.db, c.pengguna.id);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ekspor', objek: 'semua', objekId: null, ip: c.ip });
  c.unduh(`serum78-semua-data-${tanggalBerkas()}.json`, 'application/json; charset=utf-8', JSON.stringify(data, null, 1));
}

export function daftarkan(r) {
  r.get('/aplikasi/ekspor', halaman);
  r.get('/aplikasi/ekspor/semua.json', json);
  r.get(/^\/aplikasi\/ekspor\/(?<tabel>[a-z_-]{1,30})\.csv$/, csv);
}
