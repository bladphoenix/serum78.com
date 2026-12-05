// Kalkulator volume kayu: pohon berdiri (D, T, angka bentuk) dan kayu bulat (Brereton, Smalian, Huber), daftar batang + nilai.
import { kerangka, angka, pilih, segmen, centang, grid, kelompok, barisDinamis, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, pesanGalat, catatanSumber } from './core.js?v=bd4a9823a3';
import { volumeSmalian, volumeHuber, volumeBrereton } from './rumus.js?v=bd4a9823a3';
import { volumePohon, fmt, fmtRupiah } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, ANGKA_BENTUK, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'volume-kayu';
const v3 = (x) => fmt(x, 3, 3);

export function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator volume kayu', ringkas: 'Volume pohon berdiri dan kayu bulat (rumus Brereton, Smalian, Huber), untuk satu atau banyak batang.', ikon: 'hutan' });
  const mode = segmen({ label: 'Yang diukur', opsi: [{ value: 'berdiri', label: 'Pohon berdiri' }, { value: 'bulat', label: 'Kayu bulat (log)' }], nilai: P('mode') === 'bulat' ? 'bulat' : B.mode });
  const fTinggi = pilih({ label: 'Tinggi yang diukur', opsi: [{ value: 'bebas', label: 'Tinggi bebas cabang (kayu perkakas)' }, { value: 'total', label: 'Tinggi total pohon' }], nilai: P('tg') === 'total' ? 'total' : 'bebas' });
  const fBulat = centang({ label: 'Bulatkan seperti tata usaha kayu (diameter ke bawah per cm, panjang ke bawah per 10 cm)', nilai: P('bulat') === '1', hint: 'Mengikuti Perdirjen Bina Produksi Kehutanan No. P.14/VI-BIKPHH/2009 (kayu bulat rimba, selain jati). Kayu hutan tanaman sepanjang 5 m atau kurang secara resmi diukur di bontos ujung saja.' });
  const fHarga = angka({ label: 'Harga kayu (opsional)', nilai: P('harga') ?? B.harga, satuan: 'Rp/m³', wajib: false, min: 0 });

  const parseBaris = (raw, n) => (raw ? raw.split('~').slice(0, 30).map((x) => x.split(':')).filter((x) => x.length >= n) : null);
  const awalBerdiri = (P('mode') !== 'bulat' && parseBaris(P('r'), 3)) || [[B.d, B.t, B.f]];
  const awalBulat = (P('mode') === 'bulat' && parseBaris(P('r'), 4)) || [[B.dp, B.du, B.dm, B.L]];
  const berdiri = barisDinamis({
    maks: 30, min: 1, labelTambah: 'Tambah pohon', judulBaris: (i) => `Pohon ${i + 1}`,
    // Baris baru dari tombol "Tambah" menerima objek kosong, baris dari URL menerima array.
    buat: (x) => {
      const [d, t, f] = Array.isArray(x) ? x : [];
      const fD = angka({ label: 'Diameter setinggi dada (D)', nilai: d ?? '', satuan: 'cm', lebihDari: 0, max: 500, hint: 'Diukur 1,3 m dari tanah.' });
      const fT = angka({ label: 'Tinggi (T)', nilai: t ?? '', satuan: 'm', lebihDari: 0, max: 100 });
      const fF = angka({ label: 'Angka bentuk (f)', nilai: f ?? ANGKA_BENTUK, lebihDari: 0, max: 1.2, hint: 'Bawaan 0,7; tegakan tanaman intensif bisa 0,8 atau lebih.' });
      return { els: [fD.el, fT.el, fF.el], fD, fT, fF, fokus: () => fD.input.focus() };
    }
  });
  const bulat = barisDinamis({
    maks: 30, min: 1, labelTambah: 'Tambah batang', judulBaris: (i) => `Batang ${i + 1}`,
    buat: (x) => {
      const [dp, du, dm, L] = Array.isArray(x) ? x : [];
      const fDp = angka({ label: 'Diameter pangkal (Dp)', nilai: dp ?? '', satuan: 'cm', lebihDari: 0, max: 500 });
      const fDu = angka({ label: 'Diameter ujung (Du)', nilai: du ?? '', satuan: 'cm', lebihDari: 0, max: 500 });
      const fDm = angka({ label: 'Diameter tengah (opsional)', nilai: dm ?? '', satuan: 'cm', wajib: false, lebihDari: 0, max: 500, hint: 'Untuk rumus Huber.' });
      const fL = angka({ label: 'Panjang (L)', nilai: L ?? '', satuan: 'm', lebihDari: 0, max: 100 });
      return { els: [fDp.el, fDu.el, fDm.el, fL.el], fDp, fDu, fDm, fL, fokus: () => fDp.input.focus() };
    }
  });
  awalBerdiri.forEach((x) => berdiri.tambah(x));
  awalBulat.forEach((x) => bulat.tambah(x));
  const blokBerdiri = kelompok('Daftar pohon', grid(fTinggi.el), berdiri.el);
  const blokBulat = kelompok('Daftar kayu bulat', fBulat.el, bulat.el);
  k.form.append(mode.el, blokBerdiri, blokBulat, grid(fHarga.el));

  let url = '';
  function hitung() {
    const m = mode.nilai();
    blokBerdiri.hidden = m !== 'berdiri';
    blokBulat.hidden = m !== 'bulat';
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    // Baris yang baru ditambah dan masih kosong diabaikan (tanpa pesan galat) selama ada baris lain yang terisi.
    const kosong = (...f) => f.every((x) => !x.input.value.trim());
    const terisi = (items, kunci) => {
      const isiBaris = items.filter((it) => !kosong(...kunci(it)));
      for (const it of items) if (isiBaris.length && !isiBaris.includes(it)) kunci(it).forEach((x) => x.galat(''));
      return isiBaris.length ? isiBaris : items;
    };
    const harga = baca(fHarga);
    const isi = [];
    let total = 0;
    let rUrl = '';
    if (m === 'berdiri') {
      const rows = terisi(berdiri.items, (it) => [it.fD, it.fT]).map((it) => ({ d: baca(it.fD), t: baca(it.fT), f: baca(it.fF) }));
      if (!ok) { pesanGalat(k.hasil); return; }
      const vol = rows.map((r) => volumePohon(r.d, r.t, r.f));
      total = vol.reduce((a, b) => a + b, 0);
      const jenisT = fTinggi.nilai() === 'total' ? 'total batang' : 'batang bebas cabang';
      isi.push(ringkasMasukan([`${rows.length} pohon`, `tinggi ${fTinggi.nilai() === 'total' ? 'total' : 'bebas cabang'}`]));
      isi.push(statGrid([
        { nilai: v3(total), satuan: 'm³', label: `volume ${jenisT}${rows.length > 1 ? ` (${rows.length} pohon)` : ''}` },
        rows.length > 1 ? { nilai: v3(total / rows.length), satuan: 'm³/pohon', label: 'rata-rata', nada: 'info' } : null,
        harga ? { nilai: fmtRupiah(total * harga), satuan: '', label: `nilai pada ${fmtRupiah(harga)}/m³`, nada: 'gold' } : null
      ]));
      isi.push(tabel({ kepala: ['Pohon', 'D (cm)', 'T (m)', 'f', 'Volume (m³)'], baris: rows.map((r, i) => [`${i + 1}`, fmt(r.d, 1), fmt(r.t, 1), fmt(r.f, 2), v3(vol[i])]), angka: [1, 2, 3, 4], kaki: rows.length > 1 ? ['Total', '', '', '', v3(total)] : null }));
      isi.push(para('V = 0,25 × π × (D/100)² × T × f. Angka bentuk mengoreksi bentuk batang yang meruncing terhadap silinder; nilainya berbeda per jenis dan tempat tumbuh.', 'calc-mini'));
      rUrl = rows.map((r) => [fmtUrl(r.d), fmtUrl(r.t), fmtUrl(r.f)].join(':')).join('~');
    } else {
      const rows = terisi(bulat.items, (it) => [it.fDp, it.fDu, it.fDm, it.fL]).map((it) => ({ dp: baca(it.fDp), du: baca(it.fDu), dm: baca(it.fDm), L: baca(it.fL) }));
      if (!ok) { pesanGalat(k.hasil); return; }
      const bul = fBulat.nilai();
      const hit = rows.map((r) => ({ br: volumeBrereton(r.dp, r.du, r.L, bul), sm: volumeSmalian(r.dp, r.du, r.L), hu: r.dm ? volumeHuber(r.dm, r.L) : null }));
      total = hit.reduce((a, b) => a + b.br.volume, 0);
      const totSm = hit.reduce((a, b) => a + b.sm, 0);
      const adaHuber = hit.every((x) => x.hu !== null);
      const totHu = adaHuber ? hit.reduce((a, b) => a + b.hu, 0) : null;
      isi.push(ringkasMasukan([`${rows.length} batang`, bul ? 'dibulatkan sesuai P.14/2009' : 'tanpa pembulatan']));
      isi.push(statGrid([
        { nilai: v3(total), satuan: 'm³', label: 'isi rumus Brereton (dipakai tata usaha kayu)' },
        { nilai: v3(totSm), satuan: 'm³', label: 'rumus Smalian', nada: 'info' },
        totHu !== null ? { nilai: v3(totHu), satuan: 'm³', label: 'rumus Huber', nada: 'soil' } : null,
        harga ? { nilai: fmtRupiah(total * harga), satuan: '', label: `nilai (Brereton) pada ${fmtRupiah(harga)}/m³`, nada: 'gold' } : null
      ]));
      isi.push(tabel({
        kepala: ['Batang', 'Dp (cm)', 'Du (cm)', 'L (m)', bul ? 'd dibulatkan (cm)' : 'd rata-rata (cm)', 'Brereton (m³)', 'Smalian (m³)', 'Huber (m³)'],
        baris: rows.map((r, i) => [`${i + 1}`, fmt(r.dp, 1), fmt(r.du, 1), fmt(hit[i].br.p, 2), fmt(hit[i].br.d, 1), v3(hit[i].br.volume), v3(hit[i].sm), hit[i].hu !== null ? v3(hit[i].hu) : '–']),
        angka: [1, 2, 3, 4, 5, 6, 7],
        kaki: rows.length > 1 ? ['Total', '', '', '', '', v3(total), v3(totSm), totHu !== null ? v3(totHu) : '–'] : null
      }));
      if (bul) isi.push(para('Dengan pembulatan, panjang dicatat ke bawah per 10 cm dan diameter ke bawah per 1 cm, sesuai cara pengukuran tata usaha kayu bulat rimba.', 'calc-mini'));
      isi.push(para('Brereton: I = 0,7854 × d² × L ÷ 10.000 dengan d = (Dp + Du) ÷ 2. Smalian memakai rata-rata luas bontos pangkal dan ujung; Huber memakai luas penampang tengah.', 'calc-mini'));
      rUrl = rows.map((r) => [fmtUrl(r.dp), fmtUrl(r.du), r.dm ? fmtUrl(r.dm) : '', fmtUrl(r.L)].join(':')).join('~');
    }
    if (total > 0 && harga === null) isi.push(callout('tip', null, 'Isi harga per m³ untuk menaksir nilai kayu.'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { mode: m, r: rUrl, tg: m === 'berdiri' && fTinggi.nilai() === 'total' ? 'total' : null, bulat: m === 'bulat' && fBulat.nilai() ? '1' : null, harga: harga ? fmtUrl(harga) : null });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber', [SUMBER.angkaBentuk, SUMBER.p14]);
  hitung();
}
