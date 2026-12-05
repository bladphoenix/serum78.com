// Validasi masukan form di sisi server. Setiap field dideklarasikan dalam skema:
//   { tipe: 'teks'|'email'|'angka'|'koordinat'|'luas'|'enum'|'tanggal'|'centang'|'sandi',
//     label, wajib, maks, min, lebihDari, kurangDari, bulat, multibaris, pilihan }
// Hasil: { sah, nilai, galat, mentah } — `mentah` dipakai mengisi ulang form.
import { parseAngka } from '../../src/assets/js/agro.js';
import { angka } from './html.mjs';

// Karakter kendali (C0, DEL, C1 — mis. U+009B CSI yang bisa ditafsirkan terminal saat admin
// menjalankan `cli.mjs daftar-pengguna`) dan penanda arah teks (bidi) yang bisa menyamarkan isi:
// U+061C ALM, U+200B, U+200E/U+200F LRM/RLM, U+202A–U+202E, U+2066–U+2069, pemisah baris/paragraf
// U+2028/U+2029, karakter tak terlihat U+2060–U+2064 dan U+FEFF, serta karakter tag U+E0000–U+E007F
// (pasangan surogat 󠀀–\uDC7F) yang dipakai menyelundupkan teks tak terlihat.
const KENDALI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|\uDB40[\uDC00-\uDC7F]/g;
const KENDALI_UJI = new RegExp(KENDALI.source);

/** Apakah teks memuat karakter kendali/bidi (tab, CR, LF tidak termasuk)? */
export function adaKendali(v) {
  return KENDALI_UJI.test(String(v ?? ''));
}

export function bersihTeks(v, multibaris = false) {
  let s = String(v ?? '').normalize('NFC').replace(KENDALI, '');
  if (multibaris) s = s.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/\n{4,}/g, '\n\n\n');
  else s = s.replace(/[\r\n\t]+/g, ' ');
  return s.trim();
}

function ambil(sumber, nama) {
  if (!sumber) return null;
  if (typeof sumber.get === 'function') return sumber.get(nama);
  const v = sumber[nama];
  return v === undefined || v === null ? null : String(v);
}

const RE_EMAIL = /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\.]+(\.[^\s@<>()[\]",;:\\.]+)+$/;
const RE_TANGGAL = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Tanggal YYYY-MM-DD yang benar-benar ada di kalender (1900–2100). */
export function tanggalSah(s) {
  const m = RE_TANGGAL.exec(String(s || ''));
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Angka gaya Indonesia, boleh berawalan "Rp" dan berisi spasi. */
export function bacaAngka(v) {
  const s = String(v ?? '').replace(/[\s ]/g, '').replace(/^rp\.?/i, '').replace(/^(-?)rp\.?/i, '$1');
  if (!s) return NaN;
  if (!/^[-+]?[0-9.,]+$/.test(s)) return NaN;
  return parseAngka(s);
}

/** Koordinat: titik atau koma sebagai desimal, tanpa pemisah ribuan. */
export function bacaKoordinat(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!/^[-+]?\d{1,3}(\.\d{1,10})?$/.test(s)) return NaN;
  return Number(s);
}

function periksa(a, v, sumber, nama, opsi) {
  const label = a.label || nama;
  const kosong = v === null || v === undefined || String(v).trim() === '';
  // Opsi tolakKendali: karakter kendali/bidi ditolak (bukan dibuang diam-diam) — mis. data pribadi petani.
  if (a.tolakKendali && (a.tipe === 'teks' || a.tipe === 'email') && adaKendali(v)) return { galat: `${label} berisi karakter kendali yang tidak diizinkan.` };
  switch (a.tipe) {
    case 'teks': {
      const s = bersihTeks(v, a.multibaris);
      if (!s) return a.wajib ? { galat: `${label} wajib diisi.` } : { nilai: null };
      const maks = a.maks || 200;
      if (s.length > maks) return { galat: `${label} maksimal ${angka(maks, 0)} karakter (sekarang ${angka(s.length, 0)}).` };
      if (a.minPanjang && s.length < a.minPanjang) return { galat: `${label} minimal ${a.minPanjang} karakter.` };
      if (a.pola && !a.pola.test(s)) return { galat: a.pesanPola || `${label} tidak valid.` };
      return { nilai: s };
    }
    case 'email': {
      const s = bersihTeks(v).toLowerCase();
      if (!s) return a.wajib ? { galat: `${label} wajib diisi.` } : { nilai: null };
      if (s.length > 254 || !RE_EMAIL.test(s)) return { galat: 'Alamat email tidak valid.' };
      return { nilai: s };
    }
    case 'sandi': {
      const s = typeof v === 'string' ? v : '';
      if (!s) return a.wajib !== false ? { galat: `${label} wajib diisi.` } : { nilai: null };
      if (a.periksaPanjang !== false) {
        if (s.length < 8) return { galat: `${label} minimal 8 karakter.` };
        if (s.length > 200) return { galat: `${label} maksimal 200 karakter.` };
      } else if (s.length > 200) {
        return { galat: `${label} terlalu panjang.` };
      }
      return { nilai: s };
    }
    case 'angka':
    case 'koordinat':
    case 'luas': {
      if (kosong) return a.wajib ? { galat: `${label} wajib diisi.` } : { nilai: null };
      let n = a.tipe === 'koordinat' ? bacaKoordinat(v) : bacaAngka(v);
      if (!Number.isFinite(n)) return { galat: a.tipe === 'koordinat' ? `${label} harus berupa angka desimal, mis. -7.250445.` : `${label} harus berupa angka (contoh: 1.250,5).` };
      if (a.tipe === 'luas') {
        const kode = bersihTeks(ambil(sumber, nama + '_satuan') || 'm2');
        const tabelSatuan = opsi.satuanLuas || { m2: 1, are: 100, ha: 10000 };
        // Object.hasOwn: kode "constructor"/"__proto__" tidak boleh mengambil properti prototipe.
        const faktor = Object.hasOwn(tabelSatuan, kode) ? Number(tabelSatuan[kode]) : NaN;
        if (!(faktor > 0)) return { galat: `Satuan ${label.toLowerCase()} tidak dikenal.` };
        n *= faktor;
      }
      // Bulatkan SEBELUM memeriksa batas: dulu "0,0000000001" lolos "lebih dari 0" lalu tersimpan 0 dan
      // melanggar CHECK basis data (galat 500). Nilai yang sangat besar tidak dibulatkan (presisi double).
      if (Math.abs(n) < 1e6) n = Math.round(n * 1e9) / 1e9;
      if (!Number.isFinite(n)) return { galat: `${label} terlalu besar.` };
      if (a.bulat && !Number.isInteger(n)) return { galat: `${label} harus bilangan bulat.` };
      if (a.lebihDari !== undefined && !(n > a.lebihDari)) return { galat: `${label} harus lebih dari ${angka(a.lebihDari)}.` };
      if (a.min !== undefined && n < a.min) return { galat: `${label} minimal ${angka(a.min)}.` };
      if (a.kurangDari !== undefined && !(n < a.kurangDari)) return { galat: `${label} harus kurang dari ${angka(a.kurangDari)}.` };
      if (a.maks !== undefined && n > a.maks) return { galat: `${label} maksimal ${angka(a.maks)}.` };
      return { nilai: n };
    }
    case 'enum': {
      const s = bersihTeks(v);
      if (!s) return a.wajib ? { galat: `${label} wajib dipilih.` } : { nilai: null };
      const izin = (a.pilihan || []).map((o) => (typeof o === 'string' ? o : o.nilai));
      if (!izin.includes(s)) return { galat: `Pilihan ${label.toLowerCase()} tidak valid.` };
      return { nilai: s };
    }
    case 'tanggal': {
      const s = bersihTeks(v);
      if (!s) return a.wajib ? { galat: `${label} wajib diisi.` } : { nilai: null };
      if (!tanggalSah(s)) return { galat: `${label} tidak valid (format TTTT-BB-HH, mis. 2026-11-19).` };
      return { nilai: s };
    }
    case 'centang': {
      const s = bersihTeks(v).toLowerCase();
      const ya = ['1', 'on', 'ya', 'true', 'yes'].includes(s);
      if (a.wajib && !ya) return { galat: a.pesanWajib || `${label} wajib dicentang.` };
      return { nilai: ya ? 1 : 0 };
    }
    default:
      throw new Error('Tipe validasi tidak dikenal: ' + a.tipe);
  }
}

export function validasi(skema, sumber, opsi = {}) {
  const nilai = {};
  const galat = {};
  const mentah = {};
  for (const [nama, a] of Object.entries(skema)) {
    const v = ambil(sumber, nama);
    mentah[nama] = a.tipe === 'sandi' ? '' : (v ?? '');
    if (a.tipe === 'luas') mentah[nama + '_satuan'] = ambil(sumber, nama + '_satuan') || 'm2';
    const r = periksa(a, v, sumber, nama, opsi);
    if (r.galat) galat[nama] = r.galat;
    else nilai[nama] = r.nilai;
  }
  return { sah: Object.keys(galat).length === 0, nilai, galat, mentah };
}

/** Tambahkan galat lintas-field secara manual. */
export function tambahGalat(hasil, nama, pesan) {
  if (!hasil.galat[nama]) hasil.galat[nama] = pesan;
  hasil.sah = false;
  return hasil;
}
