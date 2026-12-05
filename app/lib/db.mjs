// Basis data SQLite (node:sqlite, DatabaseSync) — koneksi, migrasi berversi, dan pembantu kueri.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Kolom parameter uji tanah — id persis sama dengan src/data/kriteria/kriteria-tanah.json. */
export const PARAM_UJI = ['ph_h2o', 'c_organik', 'n_total', 'cn', 'p2o5_hcl', 'p2o5_bray', 'p2o5_olsen', 'k2o_hcl', 'ktk', 'k_dd', 'ca_dd', 'mg_dd', 'na_dd', 'kb', 'kej_al', 'dhl'];

/** Kolom yang boleh ditulis lewat sisip()/perbarui() — nama kolom tidak pernah berasal dari masukan pengguna. */
export const KOLOM = {
  pengguna: ['email', 'nama', 'hash_sandi', 'peran', 'profesi', 'instansi', 'provinsi', 'kabupaten', 'telepon', 'aktif', 'wajib_ganti_sandi', 'terakhir_masuk'],
  lahan: ['pengguna_id', 'nama', 'luas_m2', 'jenis_lahan', 'jenis_tanah', 'kepemilikan', 'ketinggian_mdpl', 'lat', 'lng', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'sumber_air', 'catatan'],
  uji_tanah: ['lahan_id', 'tanggal', 'metode', 'laboratorium', ...PARAM_UJI, 'tekstur', 'pasir', 'debu', 'liat', 'catatan'],
  musim_tanam: ['lahan_id', 'komoditas', 'komoditas_label', 'varietas', 'musim', 'tanggal_semai', 'tanggal_tanam', 'tanggal_panen_rencana', 'luas_tanam_m2', 'pola_tanam', 'jarak_tanam', 'jumlah_bibit', 'sumber_benih', 'status', 'bagikan_riset', 'catatan'],
  kegiatan: ['musim_id', 'tanggal', 'jenis', 'uraian', 'bahan', 'jumlah', 'satuan', 'biaya_rp', 'tenaga_kerja_hok', 'catatan'],
  pengamatan_opt: ['musim_id', 'tanggal', 'jenis_opt', 'nama_opt', 'intensitas_persen', 'luas_serangan_m2', 'tindakan', 'catatan'],
  panen: ['musim_id', 'tanggal', 'luas_panen_m2', 'hasil_kg', 'bentuk_hasil', 'kadar_air_persen', 'ubinan_luas_m2', 'ubinan_kg', 'harga_per_kg', 'terjual_kg', 'pembeli', 'catatan'],
  // Pendataan petani (migrasi v2). Klaster tidak disimpan — dihitung dari data situs saat ditampilkan.
  petani: ['pengguna_id', 'nama', 'alamat', 'desa', 'kecamatan', 'kabupaten_kode', 'kabupaten', 'provinsi', 'telepon', 'email', 'pekerjaan', 'pekerjaan_lain', 'kelompok_tani', 'persetujuan', 'catatan'],
  petani_lahan: ['petani_id', 'nama', 'luas_m2', 'jenis_lahan', 'komoditas', 'komoditas_lain', 'kepemilikan', 'status_kepemilikan', 'provinsi', 'kabupaten_kode', 'kabupaten', 'kecamatan', 'desa',
    'lat', 'lng', 'jenis_tanah', 'ph', 'c_organik', 'ktk', 'kb', 'p2o5_hcl', 'k2o_hcl', 'catatan']
};

const MIGRASI = [
  // v1 — skema awal
  `
  CREATE TABLE pengguna (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    nama TEXT NOT NULL,
    hash_sandi TEXT NOT NULL,
    peran TEXT NOT NULL DEFAULT 'pengguna' CHECK (peran IN ('pengguna', 'admin')),
    profesi TEXT NOT NULL DEFAULT 'lainnya',
    instansi TEXT,
    provinsi TEXT,
    kabupaten TEXT,
    telepon TEXT,
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
    wajib_ganti_sandi INTEGER NOT NULL DEFAULT 0 CHECK (wajib_ganti_sandi IN (0, 1)),
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL,
    terakhir_masuk TEXT
  );

  CREATE TABLE sesi (
    id_hash TEXT PRIMARY KEY,
    pengguna_id INTEGER NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL,
    dibuat TEXT NOT NULL,
    kedaluwarsa TEXT NOT NULL,
    ip TEXT,
    ua TEXT
  );
  CREATE INDEX idx_sesi_pengguna ON sesi(pengguna_id);
  CREATE INDEX idx_sesi_kedaluwarsa ON sesi(kedaluwarsa);

  CREATE TABLE lahan (
    id INTEGER PRIMARY KEY,
    pengguna_id INTEGER NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,
    nama TEXT NOT NULL,
    luas_m2 REAL NOT NULL CHECK (luas_m2 > 0),
    jenis_lahan TEXT NOT NULL,
    jenis_tanah TEXT,
    kepemilikan TEXT,
    ketinggian_mdpl REAL,
    lat REAL CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
    lng REAL CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180)),
    desa TEXT,
    kecamatan TEXT,
    kabupaten TEXT,
    provinsi TEXT,
    sumber_air TEXT,
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_lahan_pengguna ON lahan(pengguna_id);

  CREATE TABLE uji_tanah (
    id INTEGER PRIMARY KEY,
    lahan_id INTEGER NOT NULL REFERENCES lahan(id) ON DELETE CASCADE,
    tanggal TEXT NOT NULL,
    metode TEXT NOT NULL,
    laboratorium TEXT,
    ph_h2o REAL, c_organik REAL, n_total REAL, cn REAL,
    p2o5_hcl REAL, p2o5_bray REAL, p2o5_olsen REAL, k2o_hcl REAL,
    ktk REAL, k_dd REAL, ca_dd REAL, mg_dd REAL, na_dd REAL, kb REAL, kej_al REAL, dhl REAL,
    tekstur TEXT,
    pasir REAL CHECK (pasir IS NULL OR (pasir >= 0 AND pasir <= 100)),
    debu REAL CHECK (debu IS NULL OR (debu >= 0 AND debu <= 100)),
    liat REAL CHECK (liat IS NULL OR (liat >= 0 AND liat <= 100)),
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_uji_tanah_lahan ON uji_tanah(lahan_id);

  CREATE TABLE musim_tanam (
    id INTEGER PRIMARY KEY,
    lahan_id INTEGER NOT NULL REFERENCES lahan(id) ON DELETE CASCADE,
    komoditas TEXT NOT NULL,
    komoditas_label TEXT,
    varietas TEXT,
    musim TEXT,
    tanggal_semai TEXT,
    tanggal_tanam TEXT,
    tanggal_panen_rencana TEXT,
    luas_tanam_m2 REAL NOT NULL CHECK (luas_tanam_m2 > 0),
    pola_tanam TEXT,
    jarak_tanam TEXT,
    jumlah_bibit REAL CHECK (jumlah_bibit IS NULL OR jumlah_bibit >= 0),
    sumber_benih TEXT,
    status TEXT NOT NULL DEFAULT 'rencana' CHECK (status IN ('rencana', 'berjalan', 'selesai', 'gagal')),
    bagikan_riset INTEGER NOT NULL DEFAULT 0 CHECK (bagikan_riset IN (0, 1)),
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_musim_lahan ON musim_tanam(lahan_id);
  CREATE INDEX idx_musim_riset ON musim_tanam(bagikan_riset);

  CREATE TABLE kegiatan (
    id INTEGER PRIMARY KEY,
    musim_id INTEGER NOT NULL REFERENCES musim_tanam(id) ON DELETE CASCADE,
    tanggal TEXT NOT NULL,
    jenis TEXT NOT NULL,
    uraian TEXT,
    bahan TEXT,
    jumlah REAL CHECK (jumlah IS NULL OR jumlah >= 0),
    satuan TEXT,
    biaya_rp REAL NOT NULL DEFAULT 0 CHECK (biaya_rp >= 0),
    tenaga_kerja_hok REAL CHECK (tenaga_kerja_hok IS NULL OR tenaga_kerja_hok >= 0),
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_kegiatan_musim ON kegiatan(musim_id);

  CREATE TABLE pengamatan_opt (
    id INTEGER PRIMARY KEY,
    musim_id INTEGER NOT NULL REFERENCES musim_tanam(id) ON DELETE CASCADE,
    tanggal TEXT NOT NULL,
    jenis_opt TEXT NOT NULL,
    nama_opt TEXT NOT NULL,
    intensitas_persen REAL CHECK (intensitas_persen IS NULL OR (intensitas_persen >= 0 AND intensitas_persen <= 100)),
    luas_serangan_m2 REAL CHECK (luas_serangan_m2 IS NULL OR luas_serangan_m2 >= 0),
    tindakan TEXT,
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_opt_musim ON pengamatan_opt(musim_id);

  CREATE TABLE panen (
    id INTEGER PRIMARY KEY,
    musim_id INTEGER NOT NULL REFERENCES musim_tanam(id) ON DELETE CASCADE,
    tanggal TEXT NOT NULL,
    luas_panen_m2 REAL NOT NULL CHECK (luas_panen_m2 > 0),
    hasil_kg REAL NOT NULL CHECK (hasil_kg >= 0),
    bentuk_hasil TEXT NOT NULL,
    kadar_air_persen REAL CHECK (kadar_air_persen IS NULL OR (kadar_air_persen >= 0 AND kadar_air_persen < 100)),
    ubinan_luas_m2 REAL CHECK (ubinan_luas_m2 IS NULL OR ubinan_luas_m2 > 0),
    ubinan_kg REAL CHECK (ubinan_kg IS NULL OR ubinan_kg >= 0),
    harga_per_kg REAL CHECK (harga_per_kg IS NULL OR harga_per_kg >= 0),
    terjual_kg REAL CHECK (terjual_kg IS NULL OR terjual_kg >= 0),
    pembeli TEXT,
    catatan TEXT,
    dibuat TEXT NOT NULL,
    diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_panen_musim ON panen(musim_id);

  CREATE TABLE batas_laju (
    id INTEGER PRIMARY KEY,
    kunci TEXT NOT NULL,
    waktu INTEGER NOT NULL
  );
  CREATE INDEX idx_batas_laju_kunci ON batas_laju(kunci, waktu);

  CREATE TABLE log_audit (
    id INTEGER PRIMARY KEY,
    pengguna_id INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
    aksi TEXT NOT NULL,
    objek TEXT,
    objek_id INTEGER,
    waktu TEXT NOT NULL,
    ip TEXT
  );
  CREATE INDEX idx_log_pengguna ON log_audit(pengguna_id);
  CREATE INDEX idx_log_waktu ON log_audit(waktu);
  `,
  // v2 — pendataan petani & lahan (docs/SPEK-PENDATAAN-PETANI.md §1). Hanya menambah tabel baru,
  // sehingga aman dijalankan pada basis data produksi yang sudah berisi data.
  `
  CREATE TABLE petani (
    id INTEGER PRIMARY KEY,
    pengguna_id INTEGER NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,
    nama TEXT NOT NULL,
    alamat TEXT,
    desa TEXT, kecamatan TEXT,
    kabupaten_kode TEXT,
    kabupaten TEXT,
    provinsi TEXT NOT NULL,
    telepon TEXT,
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
    nama TEXT,
    luas_m2 REAL NOT NULL CHECK (luas_m2 > 0 AND luas_m2 <= 1e9),
    jenis_lahan TEXT NOT NULL,
    komoditas TEXT NOT NULL,
    komoditas_lain TEXT,
    kepemilikan TEXT NOT NULL,
    status_kepemilikan TEXT NOT NULL,
    provinsi TEXT NOT NULL, kabupaten_kode TEXT, kabupaten TEXT, kecamatan TEXT, desa TEXT,
    lat REAL CHECK (lat IS NULL OR (lat >= -11.5 AND lat <= 6.5)),
    lng REAL CHECK (lng IS NULL OR (lng >= 94.5 AND lng <= 141.5)),
    jenis_tanah TEXT,
    ph REAL, c_organik REAL, ktk REAL, kb REAL, p2o5_hcl REAL, k2o_hcl REAL,
    catatan TEXT,
    dibuat TEXT NOT NULL, diperbarui TEXT NOT NULL
  );
  CREATE INDEX idx_petani_lahan_petani ON petani_lahan(petani_id);
  CREATE INDEX idx_petani_lahan_provinsi ON petani_lahan(provinsi);
  `
];

/** Daftar migrasi (dipakai uji migrasi v1 → v2 pada basis data lama). */
export const MIGRASI_SQL = Object.freeze([...MIGRASI]);

export const VERSI_SKEMA = MIGRASI.length;

export const sekarang = () => new Date().toISOString();

/** Nilai yang tidak bisa diikat SQLite (undefined, boolean) diubah dulu. */
function ikat(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  return v;
}

export class Db {
  constructor(file) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.file = file;
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
    this.cache = new Map();
    this.dalamTx = false;
  }

  st(sql) {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  get(sql, ...p) { return this.st(sql).get(...p.map(ikat)); }
  all(sql, ...p) { return this.st(sql).all(...p.map(ikat)); }
  run(sql, ...p) { return this.st(sql).run(...p.map(ikat)); }
  exec(sql) { this.raw.exec(sql); }

  /** Nilai kolom pertama dari baris pertama. */
  nilai(sql, ...p) {
    const r = this.get(sql, ...p);
    if (!r) return null;
    const k = Object.keys(r)[0];
    return r[k];
  }

  /** Jalankan fn di dalam transaksi (BEGIN IMMEDIATE). Tidak boleh berisi await. */
  tx(fn) {
    if (this.dalamTx) return fn();
    this.raw.exec('BEGIN IMMEDIATE');
    this.dalamTx = true;
    try {
      const hasil = fn();
      this.raw.exec('COMMIT');
      return hasil;
    } catch (e) {
      try { this.raw.exec('ROLLBACK'); } catch { /* sudah dibatalkan */ }
      throw e;
    } finally {
      this.dalamTx = false;
    }
  }

  /** INSERT dengan kolom yang disaring daftar putih KOLOM. Mengembalikan id baru. */
  sisip(tabel, data) {
    const izin = KOLOM[tabel];
    if (!izin) throw new Error('Tabel tidak dikenal: ' + tabel);
    const kolom = izin.filter((k) => Object.prototype.hasOwnProperty.call(data, k));
    const waktu = sekarang();
    const sql = `INSERT INTO ${tabel} (${[...kolom, 'dibuat', 'diperbarui'].join(', ')}) VALUES (${[...kolom, 'dibuat', 'diperbarui'].map(() => '?').join(', ')})`;
    const r = this.run(sql, ...kolom.map((k) => data[k]), waktu, waktu);
    return Number(r.lastInsertRowid);
  }

  /** UPDATE baris `id` dengan kolom yang disaring; `syaratTambahan` = [sql, ...param] opsional. */
  perbarui(tabel, id, data, syaratTambahan) {
    const izin = KOLOM[tabel];
    if (!izin) throw new Error('Tabel tidak dikenal: ' + tabel);
    const kolom = izin.filter((k) => Object.prototype.hasOwnProperty.call(data, k));
    if (!kolom.length) return 0;
    let sql = `UPDATE ${tabel} SET ${kolom.map((k) => `${k} = ?`).join(', ')}, diperbarui = ? WHERE id = ?`;
    const param = [...kolom.map((k) => data[k]), sekarang(), id];
    if (syaratTambahan) {
      sql += ` AND ${syaratTambahan[0]}`;
      param.push(...syaratTambahan.slice(1));
    }
    return Number(this.run(sql, ...param).changes);
  }

  versiSkema() { return Number(this.nilai('PRAGMA user_version')); }

  /** Terapkan migrasi yang belum dijalankan. Mengembalikan daftar versi yang diterapkan. */
  migrasi() {
    const dipakai = [];
    let v = this.versiSkema();
    if (v > MIGRASI.length) throw new Error(`Versi skema basis data (${v}) lebih baru dari aplikasi (${MIGRASI.length}).`);
    while (v < MIGRASI.length) {
      const target = v + 1;
      this.tx(() => {
        this.raw.exec(MIGRASI[target - 1]);
        this.raw.exec(`PRAGMA user_version = ${target}`);
      });
      dipakai.push(target);
      v = target;
    }
    return dipakai;
  }

  close() {
    this.cache.clear();
    try { this.raw.close(); } catch { /* sudah ditutup */ }
  }
}

export function bukaDb(file, { migrasi = true } = {}) {
  const db = new Db(file);
  if (migrasi) db.migrasi();
  return db;
}

/** Catat jejak audit (tanpa data rahasia). */
export function catatAudit(db, { penggunaId = null, aksi, objek = null, objekId = null, ip = null }) {
  db.run('INSERT INTO log_audit (pengguna_id, aksi, objek, objek_id, waktu, ip) VALUES (?, ?, ?, ?, ?, ?)', penggunaId, aksi, objek, objekId, sekarang(), ip);
}

/** Bersihkan data kedaluwarsa: sesi habis, catatan batas laju lama, log audit > 400 hari. */
export function bersihkanKedaluwarsa(db) {
  const kini = Date.now();
  db.run('DELETE FROM sesi WHERE kedaluwarsa < ?', new Date(kini).toISOString());
  db.run('DELETE FROM batas_laju WHERE waktu < ?', kini - 24 * 3600 * 1000);
  db.run('DELETE FROM log_audit WHERE waktu < ?', new Date(kini - 400 * 24 * 3600 * 1000).toISOString());
}
