// Data situs (hasil build) dari PUBLIC_DIR/data/*.json: komoditas, tanah, pupuk, kriteria-tanah, satuan,
// serta wilayah, potensi, peta-provinsi, opt, dan status-kesuburan-ppt (format: docs/SPEK-PETA-POTENSI.md §6,
// docs/SPEK-OPT.md §3). Dimuat saat dipakai dan dimuat ulang bila mtime berubah (diperiksa paling sering tiap
// 3 detik). Setiap berkas boleh belum ada: pemanggil menerima cadangan (null/daftar kosong/38 provinsi bawaan).
import fs from 'node:fs';
import path from 'node:path';
import { populasiPerM2 } from '../../src/assets/js/agro.js';
import { PROVINSI_SLUG } from './wilayah.mjs';

const RE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RE_KODE_KAB = /^\d{2}\.\d{2}$/;
// Path SVG hanya berisi perintah dan angka (dipakai sebagai atribut d; tetap di-escape saat dirender).
const RE_PATH_SVG = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,eE+-]+$/;
const KATEGORI_OPT = ['hama', 'penyakit', 'gulma'];
const angkaHingga = (x) => typeof x === 'number' && Number.isFinite(x);
const teksIsi = (x) => typeof x === 'string' && x.trim() !== '';

class BerkasJson {
  constructor(jalur, bawaan) {
    this.jalur = jalur;
    this.bawaan = bawaan;
    this.nilai = bawaan;
    this.mtime = null;
    this.dicek = 0;
    this.versi = 0;
    this.galatTerakhir = null;
  }

  ambil() {
    const kini = Date.now();
    if (kini - this.dicek < 3000) return this.nilai;
    this.dicek = kini;
    try {
      const st = fs.statSync(this.jalur);
      if (st.mtimeMs !== this.mtime) {
        const teks = fs.readFileSync(this.jalur, 'utf8').replace(/^﻿/, '');
        const v = JSON.parse(teks);
        this.nilai = v ?? this.bawaan;
        this.mtime = st.mtimeMs;
        this.versi++;
        this.galatTerakhir = null;
      }
    } catch (e) {
      const pesan = e.code === 'ENOENT' ? 'tidak ada' : e.message;
      if (this.galatTerakhir !== pesan) {
        console.warn(`[data-situs] ${this.jalur}: ${pesan}`);
        this.galatTerakhir = pesan;
      }
      if (this.mtime === null) this.nilai = this.bawaan;
    }
    return this.nilai;
  }
}

export class DataSitus {
  constructor(publicDir) {
    const d = path.join(publicDir, 'data');
    this.berkas = {
      komoditas: new BerkasJson(path.join(d, 'komoditas.json'), []),
      tanah: new BerkasJson(path.join(d, 'tanah.json'), []),
      pupuk: new BerkasJson(path.join(d, 'pupuk.json'), []),
      kriteria: new BerkasJson(path.join(d, 'kriteria-tanah.json'), null),
      satuan: new BerkasJson(path.join(d, 'satuan.json'), null),
      wilayah: new BerkasJson(path.join(d, 'wilayah.json'), null),
      potensi: new BerkasJson(path.join(d, 'potensi.json'), null),
      peta: new BerkasJson(path.join(d, 'peta-provinsi.json'), null),
      opt: new BerkasJson(path.join(d, 'opt.json'), null),
      aturan: new BerkasJson(path.join(d, 'status-kesuburan-ppt.json'), null)
    };
    this.turunan = new Map();
  }

  /** Muat semua berkas sekali (saat server mulai) agar peringatan berkas hilang tampil di log sejak awal. */
  muatSemua() {
    this.komoditasDaftar();
    this.pupukDaftar();
    this.tanahDaftar();
    this.kriteria();
    this.satuanLuas();
    this.provinsiDaftar();
    this.potensi();
    this.petaProvinsi();
    this.optDaftar();
    this.aturanKesuburan();
  }

  /** Nilai turunan yang dihitung ulang hanya bila berkas sumbernya berubah. */
  _turunan(kunci, nama, fn) {
    const b = this.berkas[nama];
    const v = b.ambil();
    const t = this.turunan.get(kunci);
    if (t && t.versi === b.versi) return t.nilai;
    const nilai = fn(v);
    this.turunan.set(kunci, { versi: b.versi, nilai });
    return nilai;
  }

  komoditasDaftar() {
    return this._turunan('komoditasDaftar', 'komoditas', (v) => (Array.isArray(v) ? v.filter((k) => k && typeof k.slug === 'string' && k.nama) : [])
      .slice().sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id')));
  }

  komoditasPeta() {
    return this._turunan('komoditasPeta', 'komoditas', () => Object.fromEntries(this.komoditasDaftar().map((k) => [k.slug, k])));
  }

  komoditas(slug) {
    const peta = this.komoditasPeta();
    // Object.hasOwn: slug dari kueri (?komoditas=constructor) tidak boleh mengambil properti prototipe.
    return typeof slug === 'string' && Object.hasOwn(peta, slug) ? peta[slug] : null;
  }

  tanahDaftar() {
    return this._turunan('tanahDaftar', 'tanah', (v) => (Array.isArray(v) ? v.filter((t) => t && t.slug && t.nama) : []));
  }

  tanah(slug) {
    return this.tanahDaftar().find((t) => t.slug === slug) || null;
  }

  pupukDaftar() {
    return this._turunan('pupukDaftar', 'pupuk', (v) => (Array.isArray(v) ? v.filter((p) => p && p.slug && p.nama) : [])
      .slice().sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id')));
  }

  pupukPeta() {
    return this._turunan('pupukPeta', 'pupuk', () => Object.fromEntries(this.pupukDaftar().map((p) => [p.slug, p])));
  }

  kriteria() {
    const k = this.berkas.kriteria.ambil();
    return k && Array.isArray(k.parameter) ? k : null;
  }

  /** Satuan luas {kode: m²} — baku selalu tersedia, lokal dari satuan.json bila ada. */
  satuanLuas() {
    return this._turunan('satuanLuas', 'satuan', (v) => {
      const out = [
        { kode: 'm2', nama: 'm²', m2: 1, baku: true },
        { kode: 'are', nama: 'are', m2: 100, baku: true },
        { kode: 'ha', nama: 'ha', m2: 10000, baku: true }
      ];
      for (const s of (v && Array.isArray(v.luas) ? v.luas : [])) {
        if (!s || typeof s.kode !== 'string' || !/^[a-z0-9]{1,16}$/.test(s.kode)) continue;
        if (['m2', 'are', 'ha', 'km2'].includes(s.kode)) continue;
        const m2 = Number(s.m2);
        if (!(m2 > 0) || m2 > 1e7) continue;
        out.push({ kode: s.kode, nama: String(s.nama || s.kode), m2, baku: false, wilayah: s.wilayah || '' });
      }
      return out;
    });
  }

  faktorLuas() {
    return Object.fromEntries(this.satuanLuas().map((s) => [s.kode, s.m2]));
  }

  // ---------------------------------------------------------------- wilayah (/data/wilayah.json)

  /** 38 provinsi [{ slug, nama, kode_bps, pulau }] dari wilayah.json; cadangan app/lib/wilayah.mjs bila belum ada. */
  provinsiDaftar() {
    return this._turunan('provinsiDaftar', 'wilayah', (v) => {
      const lihat = new Set();
      const daftar = [];
      for (const p of (v && Array.isArray(v.provinsi) ? v.provinsi : [])) {
        if (!p || typeof p.slug !== 'string' || !RE_SLUG.test(p.slug) || !teksIsi(p.nama) || lihat.has(p.slug)) continue;
        lihat.add(p.slug);
        daftar.push({ slug: p.slug, nama: String(p.nama).trim(), kode_bps: p.kode_bps ? String(p.kode_bps) : null, pulau: teksIsi(p.pulau) ? p.pulau : null });
      }
      return daftar.length ? daftar : PROVINSI_SLUG.map((p) => ({ ...p, pulau: null }));
    });
  }

  provinsiPeta() {
    return this._turunan('provinsiPeta', 'wilayah', () => Object.fromEntries(this.provinsiDaftar().map((p) => [p.slug, p])));
  }

  /** Provinsi menurut slug (Object.hasOwn: slug dari kueri tidak boleh mengambil properti prototipe). */
  provinsi(slug) {
    const peta = this.provinsiPeta();
    return typeof slug === 'string' && Object.hasOwn(peta, slug) ? peta[slug] : null;
  }

  /** Nama provinsi untuk tampilan; slug yang tidak dikenal ditampilkan apa adanya. */
  namaProvinsi(slug) {
    const p = this.provinsi(slug);
    return p ? p.nama : (slug || '');
  }

  /** Kabupaten/kota [{ kode: "35.07", nama, jenis, provinsi: slug }] — kosong bila wilayah.json belum ada. */
  kabupatenDaftar() {
    return this._turunan('kabupatenDaftar', 'wilayah', (v) => {
      const prov = this.provinsiPeta();
      const lihat = new Set();
      const out = [];
      for (const k of (v && Array.isArray(v.kabupaten) ? v.kabupaten : [])) {
        if (!k || typeof k.kode !== 'string' || !RE_KODE_KAB.test(k.kode) || !teksIsi(k.nama) || typeof k.provinsi !== 'string' || !Object.hasOwn(prov, k.provinsi) || lihat.has(k.kode)) continue;
        lihat.add(k.kode);
        out.push({ kode: k.kode, nama: String(k.nama).trim(), jenis: k.jenis === 'kota' ? 'kota' : 'kabupaten', provinsi: k.provinsi });
      }
      return out;
    });
  }

  kabupatenPeta() {
    return this._turunan('kabupatenPeta', 'wilayah', () => Object.fromEntries(this.kabupatenDaftar().map((k) => [k.kode, k])));
  }

  kabupaten(kode) {
    const peta = this.kabupatenPeta();
    return typeof kode === 'string' && Object.hasOwn(peta, kode) ? peta[kode] : null;
  }

  /** true bila daftar kabupaten/kota tersedia (formulir memakai <select>; selain itu isian teks bebas). */
  adaKabupaten() {
    return this.kabupatenDaftar().length > 0;
  }

  // ---------------------------------------------------------------- potensi (/data/potensi.json)

  /** { komoditas: [...], provinsi: { slug: { nama, kesuburan, klaster: {...} } } } atau null. */
  potensi() {
    const v = this.berkas.potensi.ambil();
    return v && typeof v === 'object' && v.provinsi && typeof v.provinsi === 'object' && !Array.isArray(v.provinsi) && Array.isArray(v.komoditas) ? v : null;
  }

  /** Peta slug komoditas situs (padi-sawah, bawang-merah, …) → komoditas peta potensi { slug, nama, tahun }. */
  komoditasPotensi() {
    return this._turunan('komoditasPotensi', 'potensi', () => {
      const p = this.potensi();
      const out = new Map();
      for (const k of (p ? p.komoditas : [])) {
        if (!k || typeof k.slug !== 'string' || !RE_SLUG.test(k.slug)) continue;
        for (const s of (Array.isArray(k.komoditas_situs) ? k.komoditas_situs : [])) {
          if (typeof s === 'string' && !out.has(s)) out.set(s, { slug: k.slug, nama: teksIsi(k.nama) ? String(k.nama) : k.slug, tahun: k.tahun ?? null });
        }
      }
      return out;
    });
  }

  /** Data potensi satu provinsi (atau null). */
  potensiProvinsi(slug) {
    const p = this.potensi();
    if (!p || typeof slug !== 'string' || !Object.hasOwn(p.provinsi, slug)) return null;
    const x = p.provinsi[slug];
    return x && typeof x === 'object' ? x : null;
  }

  // ---------------------------------------------------------------- geometri (/data/peta-provinsi.json)

  /** { atribusi, proyeksi: { lon0, lat0, skala }, lebar, tinggi, provinsi: [{ slug, nama, d, bbox }] } atau null. */
  petaProvinsi() {
    return this._turunan('petaProvinsi', 'peta', (v) => {
      if (!v || typeof v !== 'object' || !v.proyeksi || !Array.isArray(v.provinsi)) return null;
      const { lon0, lat0, skala } = v.proyeksi;
      if (![lon0, lat0, skala, v.lebar, v.tinggi].every(angkaHingga) || !(skala > 0) || !(v.lebar > 0) || !(v.tinggi > 0)) return null;
      const provinsi = v.provinsi.filter((p) => p && typeof p.slug === 'string' && RE_SLUG.test(p.slug) && typeof p.d === 'string' && p.d.length < 200000 && RE_PATH_SVG.test(p.d)
        && Array.isArray(p.bbox) && p.bbox.length === 4 && p.bbox.every(angkaHingga))
        .map((p) => ({ slug: p.slug, nama: teksIsi(p.nama) ? String(p.nama) : p.slug, d: p.d, bbox: p.bbox.map(Number) }));
      if (!provinsi.length) return null;
      return { atribusi: teksIsi(v.atribusi) ? String(v.atribusi) : '', proyeksi: { lon0, lat0, skala }, lebar: v.lebar, tinggi: v.tinggi, provinsi };
    });
  }

  // ---------------------------------------------------------------- OPT (/data/opt.json)

  /** [{ slug, nama, nama_lain, nama_ilmiah, kategori, tanaman_inang, url }] — url selalu /opt/<kategori>/<slug>/. */
  optDaftar() {
    return this._turunan('optDaftar', 'opt', (v) => (v && Array.isArray(v.opt) ? v.opt : [])
      .filter((o) => o && typeof o.slug === 'string' && RE_SLUG.test(o.slug) && teksIsi(o.nama) && KATEGORI_OPT.includes(o.kategori))
      .map((o) => ({
        slug: o.slug, nama: String(o.nama).trim(), kategori: o.kategori,
        nama_lain: (Array.isArray(o.nama_lain) ? o.nama_lain : []).filter(teksIsi).map((x) => String(x).trim()),
        nama_ilmiah: teksIsi(o.nama_ilmiah) ? String(o.nama_ilmiah).trim() : '',
        tanaman_inang: (Array.isArray(o.tanaman_inang) ? o.tanaman_inang : []).filter((x) => typeof x === 'string'),
        url: `/opt/${o.kategori}/${o.slug}/`
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id')));
  }

  /** OPT yang tanaman inangnya memuat komoditas itu; bila tidak ada satu pun → semua OPT. */
  optUntukKomoditas(slug) {
    const semua = this.optDaftar();
    const cocok = slug ? semua.filter((o) => o.tanaman_inang.includes(slug)) : [];
    return cocok.length ? { daftar: cocok, tersaring: true } : { daftar: semua, tersaring: false };
  }

  /** OPT yang nama, nama lain, atau nama ilmiahnya sama persis (tanpa peka huruf besar/kecil). */
  optCari(nama) {
    const peta = this._turunan('optNama', 'opt', () => {
      const m = new Map();
      for (const o of this.optDaftar()) {
        for (const n of [o.nama, ...o.nama_lain, o.nama_ilmiah]) {
          const k = String(n || '').trim().toLowerCase();
          if (k && !m.has(k)) m.set(k, o);
        }
      }
      return m;
    });
    return peta.get(String(nama || '').trim().toLowerCase()) || null;
  }

  // ---------------------------------------------------------------- aturan status kesuburan PPT 1995

  aturanKesuburan() {
    const v = this.berkas.aturan.ambil();
    return v && typeof v === 'object' && Array.isArray(v.aturan) ? v : null;
  }
}

/** Pola tanam default komoditas (yang bertanda default, atau yang pertama). */
export function polaDefault(k) {
  const list = (k && k.pola_tanam) || [];
  return list.find((p) => p.default) || list[0] || null;
}

/** Cari pola menurut id; null bila tidak ada. */
export function cariPola(k, id) {
  if (!k || !id) return null;
  return (k.pola_tanam || []).find((p) => p.id === id) || null;
}

/** Populasi per m² pola (memakai populasi_m2 dari build bila ada). */
export function populasiPola(pola) {
  if (!pola) return null;
  if (Number.isFinite(pola.populasi_m2) && pola.populasi_m2 > 0) return pola.populasi_m2;
  const p = populasiPerM2(pola);
  return Number.isFinite(p) && p > 0 ? p : null;
}
