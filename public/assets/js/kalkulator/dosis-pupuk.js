// Kalkulator dosis pupuk: (A) kebutuhan hara → pupuk; (B) pupuk → hara.
import {
  h, kerangka, angka, pilih, segmen, grid, kelompok, bidangLuas, barisDinamis, pantau, statGrid, tabel, judulHasil, para, daftar,
  callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, langkahHitung, tautan, muatKomoditas, muatPupuk, muatSatuan, labelSatuanPendek
} from './core.js?v=bd4a9823a3';
import { dosisDariHara, haraDariDaftar, totalHara, kelompokKomoditas, polaDefault, fmtMassaKg } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtRentang, fmtRupiah, tengah, dosisKeKgHa, populasiPerHa, parseAngka, LABEL_HARA } from '../agro.js?v=bd4a9823a3';
import { BAWAAN } from './preset.js?v=bd4a9823a3';

const ID = 'dosis-pupuk';
const MANUAL = '';
const HARA = ['N', 'P2O5', 'K2O'];
const kd = (p, x) => (p && p.kandungan && p.kandungan[x] !== undefined ? tengah(p.kandungan[x]) || 0 : 0);

export async function mount(el, { preset, params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator dosis pupuk', ringkas: 'Ubah kebutuhan hara (N, P₂O₅, K₂O) menjadi kilogram pupuk per luas lahan, atau hitung hara dari pupuk yang Anda berikan.', ikon: 'pupuk' });
  const [komoditas, pupukData, satuanData] = await Promise.all([muatKomoditas(), muatPupuk(), muatSatuan()]);
  const peta = pupukData.peta;
  const anorganik = pupukData.daftar.filter((p) => p.kandungan && HARA.some((x) => kd(p, x) > 0) && !['organik', 'hayati'].includes(p.jenis));
  const sumberN = anorganik.filter((p) => kd(p, 'N') > 0 && kd(p, 'P2O5') === 0 && kd(p, 'K2O') === 0);
  const sumberP = anorganik.filter((p) => kd(p, 'P2O5') > 0 && kd(p, 'K2O') === 0);
  const sumberK = anorganik.filter((p) => kd(p, 'K2O') > 0 && kd(p, 'P2O5') === 0);
  const majemuk = anorganik.filter((p) => HARA.filter((x) => kd(p, x) > 0).length >= 2 && p.jenis === 'anorganik-majemuk');
  const opsiP = (list) => list.map((p) => ({ value: p.slug, label: `${p.nama} (${HARA.filter((x) => kd(p, x) > 0).map((x) => `${fmt(kd(p, x))}% ${LABEL_HARA[x]}`).join(', ')})` }));
  const pilihAda = (list, v, cad) => (list.some((p) => p.slug === v) ? v : list.some((p) => p.slug === cad) ? cad : (list[0] || {}).slug);

  // Target N, P₂O₅, K₂O dari anjuran anorganik komoditas (nilai tengah dosis; dosis per tanaman memakai populasi pola acuan).
  const targetKomoditas = (kom) => {
    const pola = polaDefault(kom);
    const popHa = pola ? populasiPerHa(pola) : null;
    const baris = ((kom.pupuk && kom.pupuk.anorganik) || []).map((e) => { const kg = dosisKeKgHa(e, popHa); return kg ? { pupuk: peta[e.pupuk], nama: e.nama || e.pupuk, kgHa: [(kg[0] + kg[1]) / 2, (kg[0] + kg[1]) / 2] } : null; }).filter(Boolean);
    const t = totalHara(baris).hara;
    const v = (x) => { const f = t.find((y) => y.kode === x); return f ? Math.round(f.kgHa[0] * 10) / 10 : 0; };
    return { N: v('N'), P2O5: v('P2O5'), K2O: v('K2O') };
  };

  // ------------------------------------------------ isian
  const mode = segmen({ label: 'Mode', opsi: [{ value: 'hara', label: 'Kebutuhan hara → pupuk' }, { value: 'pupuk', label: 'Pupuk → hara' }], nilai: P('mode') === 'pupuk' ? 'pupuk' : B.mode });
  // Hanya komoditas yang anjuran anorganiknya bisa diubah menjadi target hara (kandungan pupuknya ada di data);
  // mis. anjuran berupa produk tanpa data kandungan akan memberi target 0 yang menyesatkan.
  const grup = kelompokKomoditas(komoditas, (x) => {
    if (!(x.pupuk && Array.isArray(x.pupuk.anorganik) && x.pupuk.anorganik.length)) return false;
    const t = targetKomoditas(x);
    return t.N + t.P2O5 + t.K2O > 0;
  });
  // Pemeriksaan kewajaran: target tertinggi yang dapat diisi dari anjuran komoditas di basis data (bukan batas mutlak).
  const maksData = grup.reduce((m, g) => Math.max(m, ...g.items.map((x) => { const t = targetKomoditas(x); return Math.max(t.N, t.P2O5, t.K2O); })), 0);
  const komP = P('k') || preset || MANUAL;
  const fKom = pilih({ label: 'Isi target dari anjuran komoditas (opsional)', opsi: [{ value: MANUAL, label: '— Isi target sendiri —' }, ...grup.map((g) => ({ grup: g.label, opsi: g.items.map((x) => ({ value: x.slug, label: x.nama })) }))], nilai: grup.some((g) => g.items.some((i) => i.slug === komP)) ? komP : MANUAL, lebar: true, hint: '' });
  const fN = angka({ label: 'Target N', nilai: P('n') ?? B.N, satuan: 'kg/ha', min: 0, max: 2000 });
  const fP = angka({ label: 'Target P₂O₅', nilai: P('p') ?? B.P2O5, satuan: 'kg/ha', min: 0, max: 2000 });
  const fK = angka({ label: 'Target K₂O', nilai: P('kk') ?? B.K2O, satuan: 'kg/ha', min: 0, max: 2000 });
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  const strategi = segmen({ label: 'Strategi', opsi: [{ value: 'tunggal', label: 'Pupuk tunggal' }, { value: 'npk', label: 'NPK lalu ditambal pupuk tunggal' }], nilai: P('st') === 'npk' ? 'npk' : B.strategi });
  const fNpk = pilih({ label: 'Pupuk majemuk', opsi: opsiP(majemuk), nilai: pilihAda(majemuk, P('npk'), B.npk) });
  const fNpkDosis = angka({ label: 'Dosis NPK (opsional)', nilai: P('nd') ?? '', satuan: 'kg/ha', wajib: false, lebihDari: 0, hint: 'Kosongkan: dosis otomatis sampai salah satu hara terpenuhi.' });
  const fSN = pilih({ label: 'Sumber N', opsi: opsiP(sumberN), nilai: pilihAda(sumberN, P('sn'), B.sumberN) });
  const fSP = pilih({ label: 'Sumber P₂O₅', opsi: opsiP(sumberP), nilai: pilihAda(sumberP, P('sp'), B.sumberP) });
  const fSK = pilih({ label: 'Sumber K₂O', opsi: opsiP(sumberK), nilai: pilihAda(sumberK, P('sk'), B.sumberK) });
  const fHarga = {};
  const gHarga = grid();
  for (const key of ['npk', 'n', 'p', 'k']) {
    fHarga[key] = angka({ label: 'Harga', nilai: P(`h${key}`) ?? '', satuan: 'Rp/kg', wajib: false, min: 0 });
    gHarga.append(fHarga[key].el);
  }
  const gNpk = grid(fNpk.el, fNpkDosis.el);
  const blokA = h('div', { class: 'calc-form' },
    kelompok('Target hara & lahan', grid(fKom.el, fN.el, fP.el, fK.el, fLuas.el)),
    kelompok('Pilihan pupuk', strategi.el, gNpk, grid(fSN.el, fSP.el, fSK.el)),
    kelompok('Harga pupuk (opsional)', para('Isi harga per kg untuk menghitung biaya.', 'calc-mini'), gHarga));

  // Mode B
  const fLuasB = bidangLuas({ label: 'Luas lahan yang dipupuk', nilai: P('luasb') ?? 1000, satuanNilai: P('satuanb') || 'm2' }, satuanData.luas);
  const opsiSemua = pupukData.daftar.filter((p) => p.kandungan && Object.keys(p.kandungan).length).map((p) => ({ value: p.slug, label: p.nama }));
  const bawaanB = (() => {
    const raw = P('b');
    if (raw) return raw.split('~').map((x) => { const [slug, kg] = x.split(':'); return { slug, kg }; }).filter((x) => peta[x.slug]).slice(0, 10);
    return [{ slug: 'urea', kg: 25 }, { slug: 'sp-36', kg: 10 }, { slug: 'kcl', kg: 10 }].filter((x) => peta[x.slug]);
  })();
  const daftarB = barisDinamis({
    maks: 10, min: 1, labelTambah: 'Tambah pupuk', judulBaris: (i) => `Pupuk ${i + 1}`,
    buat: (d) => {
      const fp = pilih({ label: 'Jenis pupuk', opsi: opsiSemua, nilai: d.slug || (opsiSemua[0] || {}).value });
      const fkg = angka({ label: 'Jumlah', nilai: d.kg ?? '', satuan: 'kg', min: 0, wajib: false, placeholder: '0' });
      return { els: [fp.el, fkg.el], fp, fkg, fokus: () => fkg.input.focus() };
    }
  });
  (bawaanB.length ? bawaanB : [{}]).forEach((d) => daftarB.tambah(d));
  const blokB = h('div', { class: 'calc-form' }, kelompok('Lahan', grid(fLuasB.el)), kelompok('Pupuk yang diberikan', daftarB.el));
  k.form.append(mode.el, blokA, blokB);

  // Isi target dari komoditas
  const isiTarget = () => {
    const kom = komoditas.find((x) => x.slug === fKom.nilai());
    if (!kom) { fKom.setHint(''); return; }
    const t = targetKomoditas(kom);
    fN.set(t.N); fP.set(t.P2O5); fK.set(t.K2O);
  };
  fKom.select.addEventListener('change', isiTarget);
  if (fKom.nilai() !== MANUAL && !P('n')) isiTarget();

  // ------------------------------------------------ hitung
  let url = '';
  function hitung() {
    const m = mode.nilai();
    blokA.hidden = m !== 'hara';
    blokB.hidden = m !== 'pupuk';
    if (m === 'hara') hitungA(); else hitungB();
  }

  function hitungA() {
    const st = strategi.nilai();
    gNpk.hidden = st !== 'npk';
    const kom = komoditas.find((x) => x.slug === fKom.nilai());
    fKom.setHint(kom ? `Diisi dari anjuran umum ${kom.nama} (nilai tengah dosis): ${(kom.pupuk.anorganik || []).map((e) => `${(peta[e.pupuk] || {}).nama || e.nama || e.pupuk} ${fmtRentang(e.dosis)} ${e.satuan}`).join(', ')}.` : '');
    const hargaLabel = { npk: fNpk, n: fSN, p: fSP, k: fSK };
    for (const [key, f] of Object.entries(hargaLabel)) {
      const p = peta[f.nilai()];
      fHarga[key].el.querySelector('label').textContent = `Harga ${p ? p.nama : '—'}`;
      fHarga[key].el.hidden = key === 'npk' && st !== 'npk';
    }
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const target = { N: baca(fN), P2O5: baca(fP), K2O: baca(fK) };
    const nd = st === 'npk' ? baca(fNpkDosis) : null;
    const harga = Object.fromEntries(Object.entries(fHarga).map(([x, f]) => [x, baca(f)]));
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    if (!sumberN.length || !sumberP.length || !sumberK.length) { pesanGalat(k.hasil, 'Data pupuk belum lengkap untuk dihitung.'); return; }
    const sumber = { N: peta[fSN.nilai()], P2O5: peta[fSP.nilai()], K2O: peta[fSK.nilai()] };
    const npk = st === 'npk' ? peta[fNpk.nilai()] : null;
    const r = dosisDariHara({ target, strategi: st, sumber, npk, npkDosis: nd });
    const ha = luasM2 / 10000;
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const hargaDari = (p) => {
      if (npk && p === npk) return harga.npk;
      if (p === sumber.N) return harga.n;
      if (p === sumber.P2O5) return harga.p;
      if (p === sumber.K2O) return harga.k;
      return null;
    };
    let totalBiaya = 0;
    let adaHarga = false;
    const baris = r.baris.map((b) => {
      const total = b.kgHa * ha;
      const hg = hargaDari(b.pupuk);
      const biaya = hg ? hg * total : null;
      if (biaya !== null) { totalBiaya += biaya; adaHarga = true; }
      return [b.pupuk.halaman ? tautan(b.pupuk.halaman, b.pupuk.nama) : b.pupuk.nama, fmt(b.kgHa), fmtMassaKg(total), fmt(total / 50, 2), `${fmt(b.kgHa / 10)} g`, biaya !== null ? fmtRupiah(biaya) : '–'];
    });
    const isi = [ringkasMasukan([`target N ${fmt(target.N)} · P₂O₅ ${fmt(target.P2O5)} · K₂O ${fmt(target.K2O)} kg/ha`, `luas ${luasTeks}${luasM2Teks}`, st === 'npk' ? `${npk.nama} + pupuk tunggal` : 'pupuk tunggal'])];
    const batasCek = Math.max(300, maksData);
    const tinggi = HARA.filter((x) => target[x] > batasCek);
    if (tinggi.length) isi.push(callout('warn', 'Periksa target hara', `Target ${tinggi.map((x) => LABEL_HARA[x]).join(', ')} lebih dari ${fmt(batasCek, 0)} kg/ha, lebih tinggi daripada anjuran umum tertinggi di basis data Serum78. Pastikan yang diisi kebutuhan hara (N, P₂O₅, K₂O) per hektare, bukan bobot pupuk atau dosis per tanaman, lalu cocokkan dengan hasil uji tanah atau penyuluh.`));
    isi.push(statGrid(r.baris.map((b, i) => ({ nilai: fmtMassaKg(b.kgHa * ha), satuan: b.pupuk.nama, label: `${fmt(b.kgHa)} kg/ha · ${fmt(b.kgHa / 10)} g/m²`, nada: ['', 'gold', 'soil', 'info'][i % 4] }))));
    if (r.baris.length) isi.push(tabel({ kepala: ['Pupuk', 'kg/ha', `Total (${luasTeks})`, 'Karung 50 kg', 'Per m²', 'Biaya'], baris, angka: [1, 2, 3, 4, 5], kaki: adaHarga ? ['Total biaya', '', '', '', '', fmtRupiah(totalBiaya)] : null }));
    else isi.push(callout('note', null, 'Tidak ada pupuk yang perlu diberikan untuk target ini.'));
    const diberi = Object.fromEntries(r.hara.map((x) => [x.kode, x.kgHa]));
    isi.push(judulHasil('Hara yang diberikan'), tabel({
      kepala: ['Hara', 'Target (kg/ha)', 'Diberikan (kg/ha)', 'Selisih', `Total (${luasTeks})`],
      baris: r.hara.map((x) => {
        const tgt = HARA.includes(x.kode) ? target[x.kode] : null;
        return [x.label, tgt !== null ? fmt(tgt) : '–', fmt(x.kgHa), tgt !== null ? fmt(x.kgHa - tgt) : '–', fmtMassaKg(x.kgHa * ha)];
      }).concat(HARA.filter((x) => !(diberi[x] > 0) && target[x] > 0).map((x) => [LABEL_HARA[x], fmt(target[x]), '0', fmt(-target[x]), '–'])),
      angka: [1, 2, 3, 4]
    }));
    if (r.lebih.length) isi.push(callout('note', 'Kelebihan hara', `Pilihan pupuk ini memberi lebih dari target: ${r.lebih.map((x) => `${x.label} +${fmt(x.kg)} kg/ha`).join(', ')}. Pertimbangkan menurunkan dosis NPK atau memilih formula lain.`));
    if (r.kurang.length) isi.push(callout('warn', 'Hara belum terpenuhi', r.kurang.map((x) => `${x.label} kurang ${fmt(x.kg)} kg/ha`).join(', ') + '.'));
    isi.push(langkahHitung([...r.langkah, `Total untuk ${luasTeks}: kg/ha × ${fmt(ha, 4)} ha. Per m²: kg/ha ÷ 10 = gram.`]));
    isi.push(para('Gunakan target hara dari hasil uji tanah atau rekomendasi pemupukan spesifik lokasi. Kadar hara mengikuti data pupuk Serum78; periksa label karung.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, {
      mode: 'hara', k: fKom.nilai() || null, n: fmtUrl(target.N), p: fmtUrl(target.P2O5), kk: fmtUrl(target.K2O), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(),
      st, npk: st === 'npk' ? fNpk.nilai() : null, nd: nd ? fmtUrl(nd) : null, sn: fSN.nilai(), sp: fSP.nilai(), sk: fSK.nilai(),
      hnpk: harga.npk ? fmtUrl(harga.npk) : null, hn: harga.n ? fmtUrl(harga.n) : null, hp: harga.p ? fmtUrl(harga.p) : null, hk: harga.k ? fmtUrl(harga.k) : null
    });
  }

  function hitungB() {
    let ok = true;
    const rows = daftarB.items.map((it) => { const r = it.fkg.baca(); if (!r.ok) ok = false; return { slug: it.fp.nilai(), pupuk: peta[it.fp.nilai()], kg: r.nilai || 0 }; });
    const luasM2 = fLuasB.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const hasil = haraDariDaftar(rows, luasM2);
    const sat = satuanData.luas.find((x) => x.kode === fLuasB.satuan());
    const luasTeks = `${fmtIsian(fLuasB.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const totalKg = rows.reduce((x, r) => x + r.kg, 0);
    const isi = [
      ringkasMasukan([rows.filter((r) => r.kg > 0).map((r) => `${(r.pupuk || {}).nama || r.slug} ${fmt(r.kg)} kg`).join(' + '), `luas ${luasTeks}${luasM2Teks}`]),
      statGrid(hasil.filter((x) => HARA.includes(x.kode)).map((x, i) => ({ nilai: fmt(x.kgHa), satuan: `kg ${x.label}/ha`, label: `${fmt(x.gM2)} g/m² · total ${fmtMassaKg(x.kg)}`, nada: ['', 'gold', 'soil'][i] }))),
      hasil.length ? tabel({ kepala: ['Hara', `Total (${luasTeks})`, 'Per hektare', 'Per m²'], baris: hasil.map((x) => [x.label, fmtMassaKg(x.kg), `${fmt(x.kgHa)} kg`, `${fmt(x.gM2)} g`]), angka: [1, 2, 3] }) : callout('note', null, 'Isi jumlah pupuk untuk melihat haranya.'),
      para(`Total pupuk ${fmtMassaKg(totalKg)} = ${fmt(totalKg / (luasM2 / 10000))} kg/ha = ${fmt(totalKg * 1000 / luasM2)} g/m². Hara pupuk organik bervariasi; angka memakai nilai tengah data.`, 'calc-mini')
    ];
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { mode: 'pupuk', luasb: fmtUrl(fLuasB.baca().nilai), satuanb: fLuasB.satuan(), b: rows.filter((r) => r.kg > 0).map((r) => `${r.slug}:${fmtUrl(r.kg)}`).join('~') });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  hitung();
}
