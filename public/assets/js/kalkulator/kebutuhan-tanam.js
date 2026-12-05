// Kalkulator unggulan: kebutuhan tanam per luas lahan (titik tanam, bibit, benih, pupuk, hara, hasil, per 1 m²).
import {
  h, kerangka, angka, bidangRentang, bidangTeks, pilih, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil,
  para, daftar, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, tautan, muatKomoditas, muatPupuk,
  muatSatuan, labelSatuanPendek
} from './core.js?v=bd4a9823a3';
import { kebutuhanTanam, kelompokKomoditas, polaDefault, polaDariIsian, parseDaftarAngka, fmtMassaKg, TIPE_POLA, kaliR } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtRentang, fmtRentangJumlah, fmtJumlah, rentang } from '../agro.js?v=bd4a9823a3';
import { BAWAAN } from './preset.js?v=bd4a9823a3';

const ID = 'kebutuhan-tanam';
const KUSTOM = '__kustom';
/** Jumlah bibit yang disiapkan: dibulatkan ke atas (tidak ada pecahan bibit). */
const fmtBibit = (r) => fmtRentangJumlah(r ? [Math.ceil(r[0] - 1e-6), Math.ceil(r[1] - 1e-6)] : r);
/** Nama pupuk bertaut ke halamannya bila ada. */
const namaPupuk = (x) => (x.pupuk && x.pupuk.halaman ? tautan(x.pupuk.halaman, x.nama) : x.nama);

function nilaiKustomDariPola(p) {
  const tipe = (p && p.tipe) || 'persegi';
  if (p && Array.isArray(p.jarak_m)) {
    return { tipe, satuan: 'm', a: p.jarak_m[0], b: p.jarak_m[1] ?? p.jarak_m[0], lorong: p.lorong_cm !== undefined ? p.lorong_cm / 100 : p.lorong_m ?? 1, k: p.baris_per_unit || 2 };
  }
  const j = (p && p.jarak_cm) || [25, 25];
  return { tipe, satuan: 'cm', a: j[0], b: j[1] ?? j[0], lorong: p && p.lorong_cm !== undefined ? p.lorong_cm : p && p.lorong_m !== undefined ? p.lorong_m * 100 : 50, k: (p && p.baris_per_unit) || 2 };
}

export async function mount(el, { preset, params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator kebutuhan tanam', ringkas: 'Berapa titik tanam, bibit, benih, pupuk, dan hasil untuk luas lahan Anda — sampai hitungan per 1 m².', ikon: 'luas' });
  const [komoditas, pupukData, satuanData] = await Promise.all([muatKomoditas(), muatPupuk(), muatSatuan()]);
  const bySlug = Object.fromEntries(komoditas.map((x) => [x.slug, x]));
  const grup = kelompokKomoditas(komoditas);

  // ------------------------------------------------ isian
  let slug0 = P('k') || preset || B.k;
  let catatanAwal = '';
  if (slug0 !== KUSTOM && !bySlug[slug0]) {
    if (P('k') || preset) catatanAwal = `Data komoditas “${slug0}” belum tersedia. Pilih komoditas lain atau gunakan isian kustom.`;
    slug0 = bySlug[B.k] ? B.k : (grup[0] ? grup[0].items[0].slug : KUSTOM);
  }
  const fKom = pilih({
    label: 'Komoditas',
    opsi: [...grup.map((g) => ({ grup: g.label, opsi: g.items.map((x) => ({ value: x.slug, label: x.nama })) })), { grup: 'Lainnya', opsi: [{ value: KUSTOM, label: 'Kustom — isi jarak dan benih sendiri' }] }],
    nilai: slug0,
    hint: komoditas.length ? `${komoditas.length} komoditas dari basis data Serum78.` : 'Data komoditas belum dapat dimuat; gunakan isian kustom.'
  });
  const fPola = pilih({ label: 'Pola tanam', opsi: [], hint: 'Pola dari data komoditas, atau atur jarak sendiri.' });
  const fTipe = pilih({ label: 'Tipe pola', opsi: TIPE_POLA.map((t) => ({ value: t.id, label: t.nama })), nilai: P('tipe') || 'persegi' });
  const fSatJ = pilih({ label: 'Satuan jarak', opsi: [{ value: 'cm', label: 'cm' }, { value: 'm', label: 'meter' }], nilai: P('js') === 'm' ? 'm' : 'cm' });
  const fA = angka({ label: 'Jarak antarbaris (a)', nilai: P('a') ?? 25, lebihDari: 0 });
  const fB = angka({ label: 'Jarak dalam baris (b)', nilai: P('b') ?? 25, lebihDari: 0 });
  const fL = angka({ label: 'Lebar lorong', nilai: P('l') ?? 50, lebihDari: 0, hint: 'Jarak kosong antarunit (jajar legowo/baris ganda).' });
  const fK = angka({ label: 'Baris per unit', nilai: P('kb') ?? 2, min: 1, max: 12, bulat: true, hint: 'Legowo 2:1 → 2 baris; 4:1 → 4 baris.' });
  const fDB = bidangTeks({ label: 'Jarak dalam baris tiap baris (opsional)', nilai: P('db') ?? '', placeholder: 'mis. 12,5; 25; 25; 12,5', hint: 'Isi bila tiap baris berbeda jaraknya; pisahkan dengan titik koma.', lebar: true });
  const gKustom = grid(fTipe.el, fSatJ.el, fA.el, fB.el, fL.el, fK.el, fDB.el);
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan, hint: 'Pilih satuan baku atau satuan lokal (nilai lokal bisa berbeda antardaerah).' }, satuanData.luas);
  const fIsi = bidangRentang({ label: 'Bibit/benih per lubang', nilai: P('isi') ?? '', min: 0.01, max: 100, hint: 'Boleh rentang, mis. 2–3.' });
  const fSulam = angka({ label: 'Cadangan sulaman', nilai: P('sulam') ?? 0, satuan: '%', min: 0, max: 100, hint: 'Bibit tambahan untuk mengganti yang mati.' });
  const fDT = angka({ label: 'Daya tumbuh benih (opsional)', nilai: P('dt') ?? '', satuan: '%', wajib: false, min: 1, max: 100, hint: 'Dari label benih; kebutuhan benih dikoreksi terhadap daya tumbuh acuan data.' });
  const fB1000 = bidangRentang({ label: 'Bobot 1.000 butir (opsional)', nilai: P('b1000') ?? '', satuan: 'g', wajib: false, min: 0.001, hint: 'Untuk mengubah jumlah benih menjadi berat.' });
  const fKgHa = bidangRentang({ label: 'Anjuran benih (opsional)', nilai: P('kgha') ?? '', satuan: 'kg/ha', wajib: false, min: 0 });
  const gKustomBenih = grid(fB1000.el, fKgHa.el);

  k.form.append(
    kelompok('Komoditas & pola tanam', grid(fKom.el, fPola.el), gKustom),
    kelompok('Lahan & bibit', grid(fLuas.el, fIsi.el, fSulam.el, fDT.el), gKustomBenih)
  );

  let luasDiubah = !!P('luas');
  fLuas.input.addEventListener('input', () => { luasDiubah = true; });
  if (fLuas.unit) fLuas.unit.addEventListener('change', () => { luasDiubah = true; });

  const isiKustom = (p) => {
    const v = nilaiKustomDariPola(p);
    fTipe.set(v.tipe); fSatJ.set(v.satuan); fA.set(v.a); fB.set(v.b); fL.set(v.lorong); fK.set(v.k);
  };
  const komNow = () => (fKom.nilai() === KUSTOM ? null : bySlug[fKom.nilai()] || null);
  const isiPola = (polaId) => {
    const kom = komNow();
    const opsi = [];
    if (kom) for (const p of kom.pola_tanam) opsi.push({ value: p.id, label: `${p.nama}${p.default ? ' — acuan' : ''}` });
    opsi.push({ value: KUSTOM, label: 'Kustom — atur jarak sendiri' });
    const def = kom ? (polaDefault(kom) || {}).id : KUSTOM;
    fPola.isi(opsi, polaId && opsi.some((o) => o.value === polaId) ? polaId : def);
  };
  const polaNow = () => {
    const kom = komNow();
    if (!kom || fPola.nilai() === KUSTOM) return null;
    return kom.pola_tanam.find((p) => p.id === fPola.nilai()) || null;
  };
  const resetDariPola = () => {
    const p = polaNow();
    if (p) { fIsi.set(rentang(p.isi_per_lubang) || [1, 1]); isiKustom(p); }
  };
  const resetDariKomoditas = () => {
    const kom = komNow();
    fSulam.set(kom && kom.benih && kom.benih.sulam_persen ? kom.benih.sulam_persen : 0);
    if (!luasDiubah) {
      const tahunan = kom && (kom.tipe_tanaman === 'tahunan' || (polaDefault(kom) && (polaDefault(kom).populasi_m2 ?? 1) < 0.2));
      fLuas.set(tahunan ? 1 : B.luas);
      fLuas.setSatuan(tahunan ? 'ha' : B.satuan);
    }
    if (!kom) fIsi.set(1);
  };

  isiPola(P('pola'));
  const pAwal = polaNow();
  if (!P('isi')) fIsi.set(pAwal ? rentang(pAwal.isi_per_lubang) || [1, 1] : 1);
  if (!P('a') && pAwal) isiKustom(pAwal);
  if (!P('sulam')) { const kom = komNow(); fSulam.set(kom && kom.benih && kom.benih.sulam_persen ? kom.benih.sulam_persen : 0); }
  if (!P('luas') && komNow() && komNow().tipe_tanaman === 'tahunan') { fLuas.set(1); fLuas.setSatuan('ha'); }

  fKom.select.addEventListener('change', () => { isiPola(null); resetDariKomoditas(); resetDariPola(); });
  // Isian kustom selalu mengikuti pola terakhir yang dipilih (resetDariPola), jadi memilih "Kustom"
  // tidak menimpanya dengan pola acuan — pengguna tinggal mengubah jarak pola yang sedang dilihat.
  fPola.select.addEventListener('change', () => { if (fPola.nilai() !== KUSTOM) resetDariPola(); });

  const aturTampil = () => {
    const kustomPola = fPola.nilai() === KUSTOM;
    const tipe = fTipe.nilai();
    gKustom.hidden = !kustomPola;
    fB.el.hidden = tipe === 'segitiga';
    fL.el.hidden = !(tipe === 'legowo' || tipe === 'baris-ganda');
    fK.el.hidden = fL.el.hidden;
    fDB.el.hidden = fL.el.hidden;
    fA.input.closest('.field').querySelector('label').textContent = tipe === 'segitiga' ? 'Jarak antartanaman (s)' : tipe === 'persegi' ? 'Jarak antarbaris (a)' : 'Jarak antarbaris dalam unit (a)';
    gKustomBenih.hidden = fKom.nilai() !== KUSTOM;
  };

  // ------------------------------------------------ hitung
  let url = '';
  function hitung() {
    aturTampil();
    const kom = komNow();
    let pola = polaNow();
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    if (!pola) {
      const tipe = fTipe.nilai();
      const a = baca(fA);
      const b = tipe === 'segitiga' ? a : baca(fB);
      const legowo = tipe === 'legowo' || tipe === 'baris-ganda';
      const lorong = legowo ? baca(fL) : null;
      const kb = legowo ? baca(fK) : null;
      let dalam = null;
      if (legowo) {
        dalam = parseDaftarAngka(fDB.nilai());
        if (Number.isNaN(dalam) || (Array.isArray(dalam) && kb && dalam.length !== kb)) { fDB.galat(`Isi ${kb || 'k'} angka jarak (satu per baris), atau kosongkan.`); ok = false; } else fDB.galat('');
      }
      if (ok) pola = { ...polaDariIsian({ tipe, satuan: fSatJ.nilai(), a, b, lorong, k: kb, dalamBaris: dalam }), nama: 'kustom', satuan_tanam: kom ? (polaDefault(kom) || {}).satuan_tanam : undefined };
    }
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    const isi = baca(fIsi);
    const sulam = baca(fSulam);
    const dt = baca(fDT);
    const b1000 = kom ? null : baca(fB1000);
    const kgha = kom ? null : baca(fKgHa);
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = kebutuhanTanam({ komoditas: kom, pola, luasM2, isi, sulamPersen: sulam, dayaTumbuh: dt, bobot1000: b1000, benihKgHa: kgha, pupukMap: pupukData.peta });
    if (!r) { pesanGalat(k.hasil, 'Pola tanam tidak bisa dihitung. Periksa jarak tanam.'); return; }
    render(r, kom, pola, luasM2);
    const kustomPola = fPola.nilai() === KUSTOM;
    url = tulisUrl(ID, {
      k: kom ? kom.slug : KUSTOM, pola: kustomPola ? KUSTOM : fPola.nilai(), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(),
      isi: fmtUrl(isi), sulam: sulam ? fmtUrl(sulam) : null, dt: dt ? fmtUrl(dt) : null,
      tipe: kustomPola ? fTipe.nilai() : null, js: kustomPola ? fSatJ.nilai() : null, a: kustomPola ? fmtUrl(fA.baca().nilai) : null,
      b: kustomPola && fTipe.nilai() !== 'segitiga' ? fmtUrl(fB.baca().nilai) : null,
      l: kustomPola && !fL.el.hidden ? fmtUrl(fL.baca().nilai) : null, kb: kustomPola && !fK.el.hidden ? fmtUrl(fK.baca().nilai) : null,
      db: kustomPola && !fDB.el.hidden && fDB.nilai() ? fDB.nilai() : null,
      b1000: b1000 ? fmtUrl(b1000) : null, kgha: kgha ? fmtUrl(kgha) : null
    });
  }

  function render(r, kom, pola, luasM2) {
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${sat ? labelSatuanPendek(sat) : ''}`;
    const luasM2Teks = sat && sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const unit = r.unit;
    const bahan = r.bahan;
    // Jumlah bibit bulat: bibit ditanam dibulatkan biasa, sulaman dibulatkan ke atas (tidak ada pecahan bibit),
    // total = ditanam + sulaman (sama di kartu ringkasan dan tabel). Lahan sangat kecil (< 1 bibit) tetap desimal.
    const bulat = r.bibit[1] >= 1;
    const bibitDitanam = bulat ? r.bibit.map((v) => Math.round(v)) : r.bibit;
    const bibitSulam = bulat ? r.sulaman.map((v) => Math.ceil(v - 1e-6)) : r.sulaman;
    const bibitTotal = [bibitDitanam[0] + bibitSulam[0], bibitDitanam[1] + bibitSulam[1]];
    const isi = [ringkasMasukan([kom ? kom.nama : 'Komoditas kustom', `pola ${pola.nama === 'kustom' ? 'kustom' : pola.nama}`, `luas ${luasTeks}${luasM2Teks}`])];
    if (catatanAwal) isi.push(callout('warn', null, catatanAwal));
    const hasilTotal = r.hasil && r.hasil.totalKg ? `${fmtMassaKg(r.hasil.totalKg)}${r.hasil.periode ? ` per ${r.hasil.periode}` : ''}` : null;
    isi.push(statGrid([
      { nilai: fmtJumlah(r.titik), satuan: `${unit}`, label: `titik tanam di ${luasTeks}` },
      { nilai: fmtRentangJumlah(bibitTotal), satuan: bahan, label: r.sulamPersen ? `termasuk sulaman ${fmt(r.sulamPersen)}%` : `${fmtRentang(r.isi)} per ${unit}` },
      r.benih ? { nilai: fmtMassaKg(r.benih.kg), satuan: 'benih', label: r.benih.cara === 'anjuran' ? `anjuran ${fmtRentang(r.benih.kgHaAnjuran)} kg/ha${r.benih.koreksi || r.benih.faktorPola !== 1 ? `, disesuaikan menjadi ${fmtRentang(r.benih.kgHa)} kg/ha` : ''}` : 'dihitung dari populasi dan bobot 1.000 butir', nada: 'gold' } : null,
      hasilTotal ? { nilai: hasilTotal, satuan: r.hasil.bentuk || 'hasil', label: 'potensi hasil (varietas unggul, budidaya baik)', nada: 'soil' } : null
    ]));

    // Ringkasan per 1 m² atau per pohon
    if (!r.tahunan) {
      isi.push(judulHasil('Ringkasan per 1 m²'));
      isi.push(statGrid([
        { nilai: fmt(r.perM2), satuan: unit, label: 'titik tanam per m²' },
        { nilai: fmtRentangJumlah(kaliR(r.isi, r.perM2)), satuan: bahan, label: `${fmtRentang(r.isi)} per ${unit}` },
        r.benih ? { nilai: fmtRentang(r.benih.gM2), satuan: 'gram benih', label: 'per m²', nada: 'gold' } : null,
        r.hasil && r.hasil.perM2Kg ? { nilai: fmtRentang(r.hasil.perM2Kg), satuan: `kg ${r.hasil.bentuk || 'hasil'}`, label: 'potensi per m²', nada: 'soil' } : null
      ]));
      const pm2 = r.pupuk.filter((x) => x.gM2).map((x) => `${x.nama}: ${fmtRentang(x.gM2)} g`);
      if (pm2.length) isi.push(para(`Pupuk per m²: ${pm2.join(' · ')}.`));
      const hm2 = r.hara.map((x) => `${x.label} ${fmtRentang(x.gM2)} g`);
      if (hm2.length) isi.push(para(`Hara per m²: ${hm2.join(' · ')}.`, 'calc-mini'));
    } else {
      isi.push(judulHasil(`Ringkasan per ${unit} dan per hektare`));
      isi.push(statGrid([
        { nilai: fmt(1 / r.perM2, 1), satuan: `m² per ${unit}`, label: 'luas lahan untuk satu titik tanam' },
        { nilai: fmt(r.perHa, 0), satuan: `${unit}/ha`, label: 'populasi per hektare' },
        { nilai: fmtBibit(kaliR(r.bibitTotal, 10000 / luasM2)), satuan: `${bahan}/ha`, label: r.sulamPersen ? `termasuk sulaman ${fmt(r.sulamPersen)}%` : 'tanpa sulaman', nada: 'gold' }
      ]));
    }

    // Bibit & benih
    const bb = [
      [`Titik tanam (${unit})`, fmtJumlah(r.titik)],
      [`${bahan[0].toUpperCase()}${bahan.slice(1)} ditanam (${fmtRentang(r.isi)} per ${unit})`, fmtRentangJumlah(bibitDitanam)]
    ];
    if (r.sulamPersen) bb.push([`Cadangan sulaman ${fmt(r.sulamPersen)}%`, fmtRentangJumlah(bibitSulam)], [`Total ${bahan}`, fmtRentangJumlah(bibitTotal)]);
    if (r.benih) {
      bb.push(['Berat benih', fmtMassaKg(r.benih.kg)]);
      if (r.benih.butir) bb.push(['Jumlah butir benih (perkiraan)', fmtRentangJumlah(r.benih.butir)]);
    }
    isi.push(judulHasil('Bibit dan benih'), tabel({ kepala: ['Uraian', 'Jumlah'], baris: bb, angka: [1] }));
    if (r.benih && r.benih.koreksi) isi.push(para(`Kebutuhan benih dikoreksi ×${fmt(r.benih.faktor, 2)} karena daya tumbuh benih Anda ${fmt(fDT.baca().nilai)}% dibanding acuan ${fmt(r.benih.dtMin)}%.`, 'calc-mini'));
    if (kom && kom.benih && kom.benih.persemaian) isi.push(para(`Persemaian: ${kom.benih.persemaian}`, 'calc-mini'));

    // Pupuk
    const barisP = (list) => list.map((x) => [
      namaPupuk(x),
      x.total ? fmtMassaKg(x.total) : '–',
      x.karung ? fmtRentang(x.karung, 2) : '–',
      x.gPerTitik ? `${fmtRentang(x.gPerTitik)} g` : '–',
      x.gM2 ? `${fmtRentang(x.gM2)} g` : '–',
      x.dosisTeks || '–'
    ]);
    const kepalaP = ['Pupuk', `Total (${luasTeks})`, 'Karung 50 kg', `Per ${unit}`, 'Per m²', 'Dosis anjuran'];
    if (r.pupuk.length) {
      isi.push(judulHasil('Pupuk anorganik (anjuran umum)'), tabel({ kepala: kepalaP, baris: barisP(r.pupuk), angka: [1, 2, 3, 4] }));
      const waktu = r.pupuk.filter((x) => x.waktu).map((x) => `${x.nama}: ${x.waktu}`);
      if (waktu.length) isi.push(daftar(waktu, 'calc-mini'));
    } else if (kom) isi.push(callout('note', 'Data pupuk belum tersedia', 'Anjuran pupuk untuk komoditas ini belum ada di basis data. Gunakan kalkulator dosis pupuk dengan target hara dari hasil uji tanah.'));
    if (r.hara.length) {
      isi.push(judulHasil('Unsur hara yang diberikan'), tabel({ kepala: ['Hara', `Total (${luasTeks})`, 'Per m²', `Per ${unit}`, 'Per hektare'], baris: r.hara.map((x) => [x.label, fmtMassaKg(x.total), `${fmtRentang(x.gM2)} g`, `${fmtRentang(x.gPerTitik)} g`, `${fmtRentang(x.kgHa)} kg`]), angka: [1, 2, 3, 4] }));
    }
    for (const alt of r.alternatif) {
      if (alt.pupuk.length) isi.push(judulHasil(`Alternatif: ${alt.nama}`), tabel({ kepala: kepalaP, baris: barisP(alt.pupuk), angka: [1, 2, 3, 4] }));
    }
    if (r.organik.length || r.kapur) {
      const rows = r.organik.map((x) => [namaPupuk(x), x.total ? fmtMassaKg(x.total) : '–', x.gM2 ? fmtMassaKg(kaliR(x.gM2, 0.001)) : '–', x.dosisTeks || '–', x.waktu || '']);
      if (r.kapur) rows.push([namaPupuk(r.kapur), r.kapur.total ? fmtMassaKg(r.kapur.total) : '–', r.kapur.gM2 ? fmtMassaKg(kaliR(r.kapur.gM2, 0.001)) : '–', r.kapur.dosisTeks || '–', r.kapur.syarat || '']);
      isi.push(judulHasil('Pupuk organik dan kapur'), tabel({ kepala: ['Bahan', `Total (${luasTeks})`, 'Per m²', 'Dosis anjuran', 'Keterangan'], baris: rows, angka: [1, 2] }));
    }

    // Hasil
    if (r.hasil) {
      const t = r.hasil.totalKg ? `Potensi hasil ${fmtRentang(r.hasil.potensi)} ${r.hasil.satuan}${r.hasil.bentuk ? ` (${r.hasil.bentuk})` : ''} setara ${fmtMassaKg(r.hasil.totalKg)}${r.hasil.periode ? ` per ${r.hasil.periode}` : ''} untuk ${luasTeks}.` : `Potensi hasil ${fmtRentang(r.hasil.potensi)} ${r.hasil.satuan} ${r.hasil.bentuk}.`;
      isi.push(judulHasil('Perkiraan hasil'), para(t));
    }
    const notes = [...r.catatan];
    if (r.sumberPupuk) notes.unshift(`Sumber anjuran pupuk: ${r.sumberPupuk}.`);
    if (kom && kom.sumber_ringkas && kom.sumber_ringkas.length) notes.push(`Sumber data komoditas: ${kom.sumber_ringkas.join('; ')}.`);
    if (notes.length) isi.push(daftar(notes, 'calc-mini'));
    const link = [];
    if (kom && kom.halaman) link.push(tautan(kom.halaman, `Panduan budidaya ${kom.nama.toLowerCase()}`));
    if (kom) link.push(tautan(`/kalkulator/jadwal-tanam/?k=${encodeURIComponent(kom.slug)}`, 'Jadwal pemupukan & panen'));
    link.push(tautan('/kalkulator/dosis-pupuk/', 'Hitung dosis dari hasil uji tanah'));
    isi.push(h('ul', { class: 'chips' }, link.map((a) => { a.className = 'chip'; return h('li', {}, a); })));
    isi.push(callout('warn', 'Anjuran umum', 'Dosis dan hasil di atas adalah acuan umum. Sesuaikan dengan hasil uji tanah, varietas, dan rekomendasi penyuluh setempat.'));
    k.hasil.replaceChildren(...isi);
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  hitung();
}
