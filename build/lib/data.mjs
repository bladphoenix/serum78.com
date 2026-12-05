// Pemuat & validator data terstruktur di src/data/.
import fs from 'node:fs';
import path from 'node:path';
import { readJSON, listFiles, rel } from './util.mjs';
import * as agro from '../../src/assets/js/agro.js';

const KELOMPOK = ['pangan', 'hortikultura', 'perkebunan', 'kehutanan'];
const TIPE_POLA = ['persegi', 'segitiga', 'legowo', 'baris-ganda'];
const JENIS_PUPUK = ['anorganik-tunggal', 'anorganik-majemuk', 'pembenah', 'kapur', 'mikro', 'daun', 'organik', 'hayati', 'zpt'];
const KELOMPOK_HARA = ['non-mineral', 'makro-primer', 'makro-sekunder', 'mikro', 'bermanfaat'];

function loadDir(dir, report) {
  const out = {};
  for (const f of listFiles(dir, '.json')) {
    const base = path.basename(f, '.json');
    if (base.startsWith('_')) continue;
    const obj = readJSON(f, report.errors);
    if (!obj) continue;
    obj._file = rel(f);
    if (obj.slug && obj.slug !== base) report.errors.push(`${rel(f)}: "slug" (${obj.slug}) harus sama dengan nama berkas (${base})`);
    obj.slug = base;
    out[base] = obj;
  }
  return out;
}

function req(obj, fields, report) {
  for (const k of fields) {
    const v = obj[k];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) {
      report.errors.push(`${obj._file}: kolom wajib "${k}" kosong/tidak ada`);
    }
  }
}

function checkRange(obj, key, v, report) {
  if (v === undefined || v === null) return;
  const r = agro.rentang(v);
  if (!r) report.errors.push(`${obj._file}: "${key}" harus angka atau [min, max]`);
  else if (r[0] > r[1]) report.errors.push(`${obj._file}: "${key}" min (${r[0]}) > max (${r[1]})`);
}

function checkSources(obj, report, key = 'sumber') {
  const s = obj[key];
  if (!Array.isArray(s) || !s.length) {
    report.errors.push(`${obj._file}: "${key}" wajib berisi minimal satu rujukan`);
    return;
  }
  s.forEach((x, i) => {
    if (!x || typeof x !== 'object' || !x.judul) report.errors.push(`${obj._file}: ${key}[${i}] wajib punya "judul"`);
    if (x && x.url && !/^https?:\/\//.test(x.url)) report.errors.push(`${obj._file}: ${key}[${i}].url harus diawali http(s)://`);
  });
}

export function loadAllData(root, report) {
  const D = path.join(root, 'src', 'data');
  const data = {
    komoditas: loadDir(path.join(D, 'komoditas'), report),
    pupuk: loadDir(path.join(D, 'pupuk'), report),
    tanah: loadDir(path.join(D, 'tanah'), report),
    hara: loadDir(path.join(D, 'hara'), report),
    pohon: loadDir(path.join(D, 'pohon'), report),
    statistik: loadDir(path.join(D, 'statistik'), report),
    glosarium: [],
    kriteria: {},
    satuan: null
  };

  // Glosarium: gabungan semua berkas, dedup per istilah.
  const seen = new Map();
  for (const f of listFiles(path.join(D, 'glosarium'), '.json')) {
    const arr = readJSON(f, report.errors);
    if (!arr) continue;
    if (!Array.isArray(arr)) { report.errors.push(`${rel(f)}: glosarium harus berupa array`); continue; }
    arr.forEach((g, i) => {
      if (!g || !g.istilah || !g.definisi) { report.errors.push(`${rel(f)}[${i}]: butuh "istilah" dan "definisi"`); return; }
      const key = g.istilah.trim().toLowerCase();
      const prev = seen.get(key);
      if (prev) {
        if ((g.definisi || '').length > (prev.definisi || '').length) Object.assign(prev, g, { _file: rel(f) });
        return;
      }
      const item = { ...g, _file: rel(f) };
      seen.set(key, item);
      data.glosarium.push(item);
    });
  }
  data.glosarium.sort((a, b) => a.istilah.localeCompare(b.istilah, 'id', { sensitivity: 'base' }));

  for (const f of listFiles(path.join(D, 'kriteria'), '.json')) {
    const obj = readJSON(f, report.errors);
    if (obj) data.kriteria[path.basename(f, '.json')] = obj;
  }
  const satuanFile = path.join(D, 'satuan.json');
  if (fs.existsSync(satuanFile)) data.satuan = readJSON(satuanFile, report.errors);

  validate(data, report);
  return data;
}

function validate(data, report) {
  for (const k of Object.values(data.komoditas)) {
    req(k, ['nama', 'kelompok', 'halaman', 'pola_tanam', 'sumber'], report);
    if (k.kelompok && !KELOMPOK.includes(k.kelompok)) report.errors.push(`${k._file}: kelompok "${k.kelompok}" tidak dikenal (${KELOMPOK.join(', ')})`);
    if (k.tipe_tanaman && !['semusim', 'tahunan'].includes(k.tipe_tanaman)) report.errors.push(`${k._file}: tipe_tanaman harus "semusim" atau "tahunan"`);
    if (Array.isArray(k.pola_tanam)) {
      if (!k.pola_tanam.some((p) => p.default)) report.warnings.push(`${k._file}: tidak ada pola_tanam dengan "default": true (dipakai yang pertama)`);
      k.pola_tanam.forEach((p, i) => {
        const where = `${k._file}: pola_tanam[${i}] (${p.id || '?'})`;
        if (!p.id || !p.nama) report.errors.push(`${where}: butuh "id" dan "nama"`);
        if (!TIPE_POLA.includes(p.tipe || 'persegi')) report.errors.push(`${where}: tipe "${p.tipe}" tidak dikenal`);
        const rumus = agro.populasiPerM2Rumus(p);
        if (p.populasi_ha === undefined && rumus === null) report.errors.push(`${where}: populasi tidak bisa dihitung — periksa jarak_cm/jarak_m, lorong_cm, baris_per_unit`);
        if (p.populasi_ha !== undefined && rumus !== null) {
          const selisih = Math.abs(p.populasi_ha - rumus * 10000) / (rumus * 10000);
          if (selisih > 0.06) report.warnings.push(`${where}: populasi_ha ${p.populasi_ha} berbeda ${(selisih * 100).toFixed(0)}% dari rumus (${Math.round(rumus * 10000)}) — pastikan memang sesuai sumber`);
        }
        if (p.isi_per_lubang !== undefined) checkRange(k, `pola_tanam[${i}].isi_per_lubang`, p.isi_per_lubang, report);
      });
    }
    const st = k.syarat_tumbuh || {};
    for (const key of ['ketinggian_mdpl', 'suhu_c', 'curah_hujan_mm_th', 'ph', 'kelembapan_persen']) checkRange(k, `syarat_tumbuh.${key}`, st[key], report);
    if (st.ph) { const r = agro.rentang(st.ph); if (r && (r[0] < 2 || r[1] > 10)) report.errors.push(`${k._file}: pH di luar 2–10`); }
    for (const t of st.tanah_cocok || []) if (!data.tanah[t]) report.warnings.push(`${k._file}: tanah_cocok "${t}" belum ada di src/data/tanah/`);
    if (k.benih) checkRange(k, 'benih.kebutuhan_kg_ha', k.benih.kebutuhan_kg_ha, report);
    const pp = k.pupuk;
    if (pp) {
      const all = [...(pp.anorganik || []), ...(pp.organik || []), ...((pp.alternatif || []).flatMap((a) => a.anorganik || []))];
      if (pp.kapur) all.push(pp.kapur);
      all.forEach((e, i) => {
        if (!e.pupuk && !e.nama) report.errors.push(`${k._file}: entri pupuk #${i} butuh "pupuk" (slug) atau "nama"`);
        if (e.pupuk && !data.pupuk[e.pupuk]) report.warnings.push(`${k._file}: pupuk "${e.pupuk}" belum ada di src/data/pupuk/`);
        checkRange(k, `pupuk ${e.pupuk || e.nama}`, e.dosis, report);
        if (e.dosis !== undefined && !e.satuan) report.errors.push(`${k._file}: pupuk "${e.pupuk || e.nama}" butuh "satuan" (mis. "kg/ha")`);
      });
    }
    if (k.hasil) checkRange(k, 'hasil.potensi', k.hasil.potensi, report);
    checkSources(k, report);
  }
  for (const p of Object.values(data.pupuk)) {
    req(p, ['nama', 'jenis', 'halaman', 'sumber'], report);
    if (p.jenis && !JENIS_PUPUK.includes(p.jenis)) report.errors.push(`${p._file}: jenis "${p.jenis}" tidak dikenal (${JENIS_PUPUK.join(', ')})`);
    if (p.kandungan) for (const [h, v] of Object.entries(p.kandungan)) checkRange(p, `kandungan.${h}`, v, report);
    checkSources(p, report);
  }
  for (const t of Object.values(data.tanah)) {
    req(t, ['nama', 'halaman', 'sumber'], report);
    checkRange(t, 'ph', t.ph, report);
    checkSources(t, report);
  }
  for (const h of Object.values(data.hara)) {
    req(h, ['nama', 'simbol', 'kelompok', 'halaman', 'sumber'], report);
    if (h.kelompok && !KELOMPOK_HARA.includes(h.kelompok)) report.errors.push(`${h._file}: kelompok "${h.kelompok}" tidak dikenal (${KELOMPOK_HARA.join(', ')})`);
    for (const s of h.sumber_pupuk || []) if (!data.pupuk[s]) report.warnings.push(`${h._file}: sumber_pupuk "${s}" belum ada di src/data/pupuk/`);
    checkSources(h, report);
  }
  for (const p of Object.values(data.pohon)) {
    req(p, ['nama', 'nama_latin', 'halaman', 'jarak_tanam', 'sumber'], report);
    (p.jarak_tanam || []).forEach((j, i) => {
      if (agro.populasiPerM2(j) === null) report.errors.push(`${p._file}: jarak_tanam[${i}] tidak bisa dihitung (pakai "jarak_m": [a, b])`);
    });
    checkSources(p, report);
  }
  for (const s of Object.values(data.statistik)) {
    req(s, ['judul', 'deskripsi', 'kategori', 'sumber', 'kolom', 'baris'], report);
    if (s.sumber && !s.sumber.nama) report.errors.push(`${s._file}: sumber.nama wajib`);
    const ids = new Set((s.kolom || []).map((c) => c.id));
    (s.baris || []).forEach((b, i) => {
      for (const key of Object.keys(b)) if (!ids.has(key)) report.errors.push(`${s._file}: baris[${i}] punya kolom "${key}" yang tidak didefinisikan`);
    });
    if (s.grafik) for (const key of [s.grafik.x, ...(Array.isArray(s.grafik.y) ? s.grafik.y : [s.grafik.y])]) if (!ids.has(key)) report.errors.push(`${s._file}: grafik memakai kolom "${key}" yang tidak ada`);
  }
}

export function defaultPola(k) {
  const list = k.pola_tanam || [];
  return list.find((p) => p.default) || list[0] || null;
}

/** Versi ringkas data komoditas untuk browser (kalkulator & widget beranda). */
export function komoditasForClient(data) {
  return Object.values(data.komoditas)
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    .map((k) => {
      const { _file, sumber, ...rest } = k;
      const pola = (k.pola_tanam || []).map((p) => ({ ...p, populasi_m2: agro.populasiPerM2(p) }));
      return { ...rest, pola_tanam: pola, sumber_ringkas: (sumber || []).slice(0, 3).map((s) => s.judul) };
    });
}

export function stripPrivate(obj) {
  if (Array.isArray(obj)) return obj.map(stripPrivate);
  if (obj && typeof obj === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(obj)) if (!k.startsWith('_')) o[k] = stripPrivate(v);
    return o;
  }
  return obj;
}
