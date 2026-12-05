// API publik: /api/kesehatan, /api/statistik/ringkas, dan /api/petani/ringkas (agregat anonim, CORS *,
// cache 10 menit).
import { GalatHttp } from '../lib/http.mjs';
import { VERSI } from '../config.mjs';
import { ringkasPublik } from '../lib/petani.mjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Content-Type',
  'Access-Control-Max-Age': '86400'
};

export const N_MIN = 3;
// Selain ≥ 3 musim, kelompok harus berasal dari ≥ 3 pengguna berbeda: tiga musim milik satu petani
// di satu provinsi tetap data satu orang (rata-ratanya = produktivitas petani itu).
export const KONTRIBUTOR_MIN = 3;
const BATAS_WAJAR_T_HA = 300; // di atas ini dianggap salah ketik dan tidak diikutkan

const bulat2 = (x) => Math.round(x * 100) / 100;

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const t = Math.floor(s.length / 2);
  return s.length % 2 ? s[t] : (s[t - 1] + s[t]) / 2;
}

function ringkasKelompok(nilai) {
  return { n: nilai.length, rata_t_ha: bulat2(nilai.reduce((s, x) => s + x, 0) / nilai.length), median_t_ha: bulat2(median(nilai)) };
}

/**
 * Agregat anonim dari musim bagikan_riset = 1 yang punya panen. Kelompok: komoditas + bentuk hasil
 * (mis. "Padi sawah (GKP)"), lalu per provinsi. Hanya kelompok dengan n ≥ 3 musim DARI ≥ 3 pengguna
 * berbeda yang ditampilkan; bila sisa provinsi yang disembunyikan tidak memenuhi syarat yang sama
 * (mis. 1–2 musim, atau 3 musim milik satu orang), kelompok provinsi terkecil ikut disembunyikan agar
 * nilai sisa tidak bisa dihitung dari selisih nasional − provinsi tampil (supresi komplementer).
 * Komoditas "lainnya" (label bebas ketikan pengguna) tidak pernah diikutkan.
 */
export function hitungStatistik(db, data) {
  const baris = db.all(`SELECT m.komoditas, m.luas_tanam_m2, l.provinsi, l.pengguna_id AS uid,
      SUM(p.hasil_kg) AS kg, SUM(p.luas_panen_m2) AS luas_panen,
      (SELECT p2.bentuk_hasil FROM panen p2 WHERE p2.musim_id = m.id GROUP BY p2.bentuk_hasil ORDER BY SUM(p2.hasil_kg) DESC, p2.bentuk_hasil LIMIT 1) AS bentuk
    FROM musim_tanam m
    JOIN lahan l ON l.id = m.lahan_id
    JOIN pengguna u ON u.id = l.pengguna_id
    JOIN panen p ON p.musim_id = m.id
    WHERE m.bagikan_riset = 1 AND u.aktif = 1 AND m.komoditas <> 'lainnya'
    GROUP BY m.id`);
  const grup = new Map();
  let total = 0;
  for (const r of baris) {
    const luasPanen = Math.min(Number(r.luas_panen) || 0, Number(r.luas_tanam_m2) || Infinity);
    if (!(luasPanen > 0) || !Number.isFinite(r.kg)) continue;
    const tHa = (r.kg / luasPanen) * 10;
    if (!Number.isFinite(tHa) || tHa < 0 || tHa > BATAS_WAJAR_T_HA) continue;
    total++;
    const kunci = `${r.komoditas}|${r.bentuk || ''}`;
    if (!grup.has(kunci)) grup.set(kunci, { slug: r.komoditas, bentuk: r.bentuk || null, isi: [] });
    grup.get(kunci).isi.push({ tHa, uid: r.uid, prov: r.provinsi || '' });
  }
  // Layak tampil: ≥ N_MIN musim dan ≥ KONTRIBUTOR_MIN pengguna berbeda.
  const layak = (isi) => isi.length >= N_MIN && new Set(isi.map((x) => x.uid)).size >= KONTRIBUTOR_MIN;
  const nilaiDari = (isi) => isi.map((x) => x.tHa);
  const hasil = [];
  const urutGrup = [...grup.values()].sort((a, b) => b.isi.length - a.isi.length || a.slug.localeCompare(b.slug));
  for (const g of urutGrup) {
    if (!layak(g.isi)) continue;
    const k = data ? data.komoditas(g.slug) : null;
    const nama = `${k ? k.nama : g.slug}${g.bentuk ? ` (${g.bentuk})` : ''}`;
    hasil.push({ komoditas: nama, slug: g.slug, bentuk: g.bentuk, provinsi: null, ...ringkasKelompok(nilaiDari(g.isi)) });
    const perProv = new Map();
    for (const x of g.isi) {
      if (!x.prov) continue; // tanpa provinsi → hanya masuk angka nasional
      if (!perProv.has(x.prov)) perProv.set(x.prov, []);
      perProv.get(x.prov).push(x);
    }
    const tampil = [...perProv.entries()].filter(([, isi]) => layak(isi)).map(([p, isi]) => ({ p, isi }));
    tampil.sort((a, b) => a.isi.length - b.isi.length || a.p.localeCompare(b.p, 'id'));
    // Sisa = musim yang tidak termasuk provinsi tampil; nilainya bisa dihitung dari selisih.
    const sisa = () => {
      const ada = new Set(tampil.map((t) => t.p));
      return g.isi.filter((x) => !ada.has(x.prov));
    };
    let r = sisa();
    while (r.length > 0 && !layak(r) && tampil.length) {
      tampil.shift();
      r = sisa();
    }
    tampil.sort((a, b) => b.isi.length - a.isi.length || a.p.localeCompare(b.p, 'id'));
    for (const t of tampil) hasil.push({ komoditas: nama, slug: g.slug, bentuk: g.bentuk, provinsi: t.p, ...ringkasKelompok(nilaiDari(t.isi)) });
  }
  return { diperbarui: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), total, n_minimum: N_MIN, produktivitas: hasil };
}

function statistikRingkas(app) {
  const kini = Date.now();
  const c = app.cacheApi.get('ringkas');
  if (c && kini - c.waktu < app.konfig.cacheApiMs) return c.json;
  const json = JSON.stringify(hitungStatistik(app.db, app.data));
  app.cacheApi.set('ringkas', { waktu: kini, json });
  return json;
}

/**
 * Agregat pendataan petani (SPEK-PENDATAAN-PETANI §9). Satu tembolok untuk agregat lengkap; ?provinsi= hanya
 * menyaring daftar provinsinya. Dulu slug yang lolos pola tetapi bukan provinsi (?provinsi=zzz1, zzz2, …) tidak
 * pernah ditembolok, sehingga setiap permintaan tamu menghitung ulang seluruh petani + klaster (beban CPU).
 */
function petaniRingkas(app, provinsi) {
  const kini = Date.now();
  let c = app.cacheApi.get('petani-ringkas');
  if (!c || kini - c.waktu >= app.konfig.cacheApiMs) {
    const data = ringkasPublik(app.db, app.data);
    c = { waktu: kini, data, json: JSON.stringify(data) };
    app.cacheApi.set('petani-ringkas', c);
  }
  if (!provinsi) return c.json;
  return JSON.stringify({ ...c.data, provinsi: c.data.provinsi.filter((p) => p.provinsi === provinsi) });
}

export async function tangani(c) {
  const p = c.path.length > 1 ? c.path.replace(/\/+$/, '') : c.path;
  if (c.metode === 'OPTIONS') {
    c.kirim(204, { ...CORS, 'Cache-Control': 'public, max-age=86400' });
    return;
  }
  if (c.metode !== 'GET' && c.metode !== 'HEAD') {
    c.headerTambahan.Allow = 'GET, HEAD, OPTIONS';
    throw new GalatHttp(405, 'Hanya metode GET yang didukung.');
  }
  if (p === '/api/kesehatan') {
    try {
      c.db.nilai('SELECT 1');
      return c.json(200, { ok: true, versi: VERSI }, CORS);
    } catch {
      return c.json(503, { ok: false, versi: VERSI }, CORS);
    }
  }
  if (p === '/api/statistik/ringkas') {
    const json = statistikRingkas(c.app);
    return c.kirim(200, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600' }, json);
  }
  if (p === '/api/petani/ringkas') {
    const prov = c.query.get('provinsi') || '';
    if (prov && !/^[a-z0-9-]{1,64}$/.test(prov)) throw new GalatHttp(400, 'Parameter provinsi tidak valid (gunakan slug, mis. jawa-timur).');
    const json = petaniRingkas(c.app, prov);
    return c.kirim(200, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600' }, json);
  }
  throw new GalatHttp(404, 'Endpoint tidak ditemukan.');
}
