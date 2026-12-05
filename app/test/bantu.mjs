// Pembantu uji: server pada port acak dengan DB sementara + klien HTTP bercookie.
// (Berkas ini juga dijalankan oleh `node --test app/test/` tetapi tidak berisi uji.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buatAplikasi } from '../server.mjs';
import { bacaKonfigurasi, ROOT } from '../config.mjs';

export const FIXTURE_PUBLIC = path.join(ROOT, 'app', 'test', 'fixture');

/** Jalankan server uji. `timpa` = nilai konfigurasi, `env` = variabel lingkungan tambahan. */
export async function mulaiServer(timpa = {}, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's78uji-'));
  const konfig = bacaKonfigurasi({
    NODE_ENV: 'test',
    DB_PATH: path.join(dir, 'uji.db'),
    PUBLIC_DIR: FIXTURE_PUBLIC,
    SHELL_PATH: path.join(dir, 'tidak-ada', 'shell.html'),
    SESSION_SECRET: 'rahasia-uji-'.padEnd(48, 'x'),
    LOG_REQUESTS: '0',
    BASE_URL: 'https://serum78.com',
    ...env
  }, { cacheApiMs: 0, ...timpa });
  const app = buatAplikasi(konfig);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return {
    app, base, dir, konfig, db: app.db,
    async tutup() {
      await app.tutup();
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* berkas WAL di Windows kadang masih terkunci */ }
    }
  };
}

export function ambilCsrf(teks) {
  const m = /name="_csrf" value="([^"]+)"/.exec(teks || '');
  return m ? m[1] : null;
}

export function idDariLokasi(lokasi) {
  const m = /\/(\d+)(?:[/?#]|$)/.exec(lokasi || '');
  return m ? Number(m[1]) : null;
}

export class Klien {
  constructor(base, { ip } = {}) {
    this.base = base;
    this.cookies = new Map();
    this.ip = ip || null;
  }

  simpanCookie(res) {
    for (const sc of res.headers.getSetCookie()) {
      const [pasangan, ...atribut] = sc.split(';');
      const i = pasangan.indexOf('=');
      const k = pasangan.slice(0, i).trim();
      const v = pasangan.slice(i + 1).trim();
      if (atribut.some((a) => /^\s*max-age=0\s*$/i.test(a)) || v === '') this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }

  header(tambahan = {}) {
    const h = { ...tambahan };
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (this.ip) h['x-real-ip'] = this.ip;
    return h;
  }

  async minta(metode, p, { headers = {}, body } = {}) {
    const res = await fetch(this.base + p, { method: metode, redirect: 'manual', headers: this.header(headers), body });
    this.simpanCookie(res);
    const teks = await res.text();
    return { status: res.status, headers: res.headers, teks, lokasi: res.headers.get('location') };
  }

  get(p, opsi) { return this.minta('GET', p, opsi); }

  /** POST form urlencoded. data: objek; nilai array → field berulang. */
  post(p, data = {}, { headers = {}, mentah } = {}) {
    const b = new URLSearchParams();
    for (const [k, v] of Object.entries(data)) {
      if (Array.isArray(v)) v.forEach((x) => b.append(k, x));
      else if (v !== undefined && v !== null) b.append(k, String(v));
    }
    return this.minta('POST', p, { headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: mentah !== undefined ? mentah : b.toString() });
  }

  /** GET halaman form → ambil _csrf → POST. */
  async kirim(halaman, aksi, data = {}, opsi = {}) {
    const h = await this.get(halaman);
    const token = ambilCsrf(h.teks);
    if (!token) throw new Error(`Token CSRF tidak ditemukan di ${halaman} (status ${h.status})`);
    return this.post(aksi || halaman, { _csrf: token, ...data }, opsi);
  }

  /** Token CSRF dari halaman tertentu. */
  async csrf(halaman = '/aplikasi/akun') {
    return ambilCsrf((await this.get(halaman)).teks);
  }
}

let nomor = 0;
/** Daftar akun baru (otomatis masuk). Mengembalikan klien bersesi. */
export async function penggunaBaru(base, data = {}) {
  nomor++;
  const k = new Klien(base, { ip: data.ip || `10.0.${Math.floor(nomor / 250)}.${(nomor % 250) + 1}` });
  const isian = {
    nama: data.nama || `Petani Uji ${nomor}`,
    email: data.email || `uji${nomor}-${Date.now()}@contoh.id`,
    sandi: data.sandi || 'sandi-rahasia-123',
    sandi_ulang: data.sandi || 'sandi-rahasia-123',
    profesi: data.profesi || 'petani',
    provinsi: data.provinsi || 'Jawa Tengah',
    setuju: '1',
    website: ''
  };
  const r = await k.kirim('/aplikasi/daftar', '/aplikasi/daftar', isian);
  if (r.status !== 303) throw new Error(`Daftar gagal (${r.status}): ${r.teks.slice(0, 300)}`);
  k.email = isian.email;
  k.sandi = isian.sandi;
  k.nama = isian.nama;
  return k;
}

/** Buat lahan → id. */
export async function buatLahan(k, data = {}) {
  const r = await k.kirim('/aplikasi/lahan/baru', '/aplikasi/lahan/baru', { nama: 'Sawah Uji', luas_m2: '2500', luas_m2_satuan: 'm2', jenis_lahan: 'sawah-irigasi', provinsi: 'Jawa Tengah', ...data });
  if (r.status !== 303) throw new Error(`Buat lahan gagal (${r.status}): ${r.teks.slice(0, 500)}`);
  return idDariLokasi(r.lokasi);
}

export async function buatMusim(k, lahanId, data = {}) {
  const r = await k.kirim(`/aplikasi/lahan/${lahanId}/musim/baru`, `/aplikasi/lahan/${lahanId}/musim/baru`, {
    komoditas: 'padi-sawah', luas_tanam_m2: '2500', luas_tanam_m2_satuan: 'm2', status: 'berjalan', pola_tanam: 'jarwo-2-1', musim: 'MT I 2026', ...data
  });
  if (r.status !== 303) throw new Error(`Buat musim gagal (${r.status}): ${r.teks.slice(0, 800)}`);
  return idDariLokasi(r.lokasi);
}

export async function buatAnak(k, musimId, jenis, data) {
  const r = await k.kirim(`/aplikasi/musim/${musimId}/${jenis}/baru`, `/aplikasi/musim/${musimId}/${jenis}/baru`, data);
  if (r.status !== 303) throw new Error(`Buat ${jenis} gagal (${r.status}): ${r.teks.slice(0, 800)}`);
  // id catatan baru = baris terakhir milik musim (diambil lewat halaman ubah tidak praktis) → cari di DB lewat pemanggil
  return r;
}

/** Hapus tag untuk pencarian teks sederhana. */
export function teksPolos(h) {
  return String(h).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}
