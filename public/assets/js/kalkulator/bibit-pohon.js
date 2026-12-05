// Kalkulator kebutuhan bibit pohon: lubang tanam, bibit tanam, sulaman, cadangan persemaian, volume galian lubang.
import { kerangka, angka, pilih, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, tautan, catatanSumber, muatPohon, muatKomoditas, muatSatuan, labelSatuanPendek, h } from './core.js?v=bd4a9823a3';
import { bibitPohon, polaDariIsian } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtJumlah } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, SULAM_RHL_PERSEN, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'bibit-pohon';
const KUSTOM = '__kustom';

export async function mount(el, { preset, params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator kebutuhan bibit pohon', ringkas: 'Jumlah lubang tanam, bibit, sulaman, dan cadangan untuk penanaman pohon, kebun, atau rehabilitasi lahan.', ikon: 'hutan' });
  const [pohon, komoditas, satuanData] = await Promise.all([muatPohon(), muatKomoditas(), muatSatuan()]);
  const tahunan = komoditas.filter((x) => x.tipe_tanaman === 'tahunan');
  const sumberJenis = {};
  for (const p of pohon) sumberJenis[p.slug] = { slug: p.slug, nama: p.nama, latin: p.nama_latin, halaman: p.halaman, pola: p.jarak_tanam, jenis: 'pohon' };
  for (const x of tahunan) if (!sumberJenis[x.slug]) sumberJenis[x.slug] = { slug: x.slug, nama: x.nama, latin: x.nama_latin, halaman: x.halaman, pola: x.pola_tanam, jenis: 'komoditas', sulam: x.benih && x.benih.sulam_persen };
  const urut = (a, b) => a.nama.localeCompare(b.nama, 'id');
  const opsiJenis = [{ value: KUSTOM, label: 'Kustom — atur jarak sendiri' }];
  if (pohon.length) opsiJenis.push({ grup: 'Pohon kehutanan', opsi: pohon.slice().sort(urut).map((p) => ({ value: p.slug, label: p.nama })) });
  const tahunanSaja = tahunan.filter((x) => !pohon.some((p) => p.slug === x.slug));
  if (tahunanSaja.length) opsiJenis.push({ grup: 'Tanaman tahunan (perkebunan & buah)', opsi: tahunanSaja.sort(urut).map((x) => ({ value: x.slug, label: x.nama })) });
  let slug0 = P('p') || preset || B.p || KUSTOM;
  let catatanAwal = '';
  if (slug0 !== KUSTOM && !sumberJenis[slug0]) { catatanAwal = `Data “${slug0}” belum tersedia; gunakan jarak kustom.`; slug0 = KUSTOM; }

  const fJenis = pilih({ label: 'Jenis pohon/tanaman', opsi: opsiJenis, nilai: slug0, hint: pohon.length || tahunan.length ? '' : 'Data jenis pohon sedang disusun; gunakan jarak kustom.' });
  const fPola = pilih({ label: 'Jarak tanam', opsi: [] });
  const fTipe = pilih({ label: 'Pola', opsi: [{ value: 'persegi', label: 'Persegi / bujur sangkar (a × b)' }, { value: 'segitiga', label: 'Segitiga sama sisi (s)' }], nilai: P('tipe') === 'segitiga' ? 'segitiga' : B.tipe });
  const fA = angka({ label: 'Jarak antarbaris (a)', nilai: P('a') ?? B.a, satuan: 'm', lebihDari: 0, max: 50 });
  const fB = angka({ label: 'Jarak dalam baris (b)', nilai: P('b') ?? B.b, satuan: 'm', lebihDari: 0, max: 50 });
  const gKustom = grid(fTipe.el, fA.el, fB.el);
  const fLuas = bidangLuas({ label: 'Luas tanam', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  const fSulam = angka({ label: 'Bibit sulaman', nilai: P('sulam') ?? B.sulam, satuan: '%', min: 0, max: 100, hint: `Permen LHK 23/2021: sulaman tahun berjalan paling banyak ${SULAM_RHL_PERSEN}%.` });
  const fCad = angka({ label: 'Cadangan persemaian', nilai: P('cad') ?? B.cadangan, satuan: '%', min: 0, max: 100, hint: 'Tambahan bibit di persemaian untuk mengganti bibit yang mati atau tidak lolos seleksi.' });
  const fLp = angka({ label: 'Panjang lubang', nilai: P('lp') ?? '', satuan: 'cm', wajib: false, lebihDari: 0, max: 300 });
  const fLl = angka({ label: 'Lebar lubang', nilai: P('ll') ?? '', satuan: 'cm', wajib: false, lebihDari: 0, max: 300 });
  const fLd = angka({ label: 'Dalam lubang', nilai: P('ld') ?? '', satuan: 'cm', wajib: false, lebihDari: 0, max: 300, hint: 'Opsional; untuk menghitung volume galian.' });
  k.form.append(kelompok('Jenis & jarak tanam', grid(fJenis.el, fPola.el), gKustom), kelompok('Lahan & cadangan', grid(fLuas.el, fSulam.el, fCad.el)), kelompok('Ukuran lubang tanam (opsional)', grid(fLp.el, fLl.el, fLd.el)));

  const jenisNow = () => sumberJenis[fJenis.nilai()] || null;
  const isiPola = (id) => {
    const j = jenisNow();
    const opsi = [];
    if (j) for (const p of j.pola || []) opsi.push({ value: p.id, label: `${p.nama}${p.default ? ' — umum' : ''}` });
    opsi.push({ value: KUSTOM, label: 'Kustom — isi jarak sendiri' });
    const def = j ? ((j.pola || []).find((p) => p.default) || (j.pola || [])[0] || { id: KUSTOM }).id : KUSTOM;
    fPola.isi(opsi, id && opsi.some((o) => o.value === id) ? id : def);
  };
  const polaNow = () => { const j = jenisNow(); return j && fPola.nilai() !== KUSTOM ? (j.pola || []).find((p) => p.id === fPola.nilai()) || null : null; };
  const isiKustom = (p) => {
    if (!p) return;
    const jm = Array.isArray(p.jarak_m) ? p.jarak_m : Array.isArray(p.jarak_cm) ? p.jarak_cm.map((x) => x / 100) : null;
    if (!jm) return;
    fTipe.set(p.tipe === 'segitiga' ? 'segitiga' : 'persegi'); fA.set(jm[0]); fB.set(jm[1] ?? jm[0]);
  };
  isiPola(P('pola'));
  // Saat dibuka dengan ?p=…: pakai % sulaman data komoditas (bila ada) dan samakan isian kustom dengan pola terpilih,
  // sama seperti ketika jenis dipilih dari daftar.
  if (!P('sulam')) { const j0 = jenisNow(); if (j0 && j0.sulam) fSulam.set(j0.sulam); }
  if (!P('a')) isiKustom(polaNow());
  fJenis.select.addEventListener('change', () => { isiPola(null); const j = jenisNow(); if (j && j.sulam) fSulam.set(j.sulam); isiKustom(polaNow()); });
  fPola.select.addEventListener('change', () => isiKustom(polaNow()));

  let url = '';
  function hitung() {
    const kustom = fPola.nilai() === KUSTOM;
    gKustom.hidden = !kustom;
    fB.el.hidden = fTipe.nilai() === 'segitiga';
    fA.el.querySelector('label').textContent = fTipe.nilai() === 'segitiga' ? 'Jarak antarpohon (s)' : 'Jarak antarbaris (a)';
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    let pola = polaNow();
    let a = null;
    let b = null;
    if (!pola) {
      a = baca(fA);
      b = fTipe.nilai() === 'segitiga' ? a : baca(fB);
      if (ok) pola = { ...polaDariIsian({ tipe: fTipe.nilai(), satuan: 'm', a, b }), nama: fTipe.nilai() === 'segitiga' ? `segitiga ${fmt(a)} m` : `${fmt(a)} × ${fmt(b)} m` };
    }
    const sulam = baca(fSulam);
    const cad = baca(fCad);
    const lp = baca(fLp);
    const ll = baca(fLl);
    const ld = baca(fLd);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const lubangCm = lp && ll && ld ? { p: lp, l: ll, d: ld } : null;
    const r = bibitPohon({ pola, luasM2, sulamPersen: sulam, cadanganPersen: cad, lubangCm });
    if (!r) { pesanGalat(k.hasil, 'Jarak tanam tidak bisa dihitung.'); return; }
    const j = jenisNow();
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const isi = [ringkasMasukan([j ? j.nama : 'Jenis kustom', `jarak ${pola.nama}`, `luas ${luasTeks}${luasM2Teks}`])];
    if (catatanAwal) isi.push(callout('warn', null, catatanAwal));
    isi.push(statGrid([
      { nilai: fmtJumlah(r.lubang), satuan: 'lubang', label: `bibit ditanam di ${luasTeks}` },
      { nilai: fmtJumlah(r.sulaman), satuan: 'bibit', label: `sulaman ${fmt(sulam)}%`, nada: 'gold' },
      cad ? { nilai: fmtJumlah(r.cadangan), satuan: 'bibit', label: `cadangan persemaian ${fmt(cad)}%`, nada: 'info' } : null,
      { nilai: fmtJumlah(r.total), satuan: 'bibit', label: 'total bibit yang disiapkan', nada: 'soil' }
    ]));
    const rows = [
      ['Pohon per hektare', fmt(r.perHa, 0)],
      ['Luas lahan per pohon', `${fmt(r.luasPerPohonM2, 2)} m²`],
      ['Lubang tanam (bibit ditanam)', fmtJumlah(r.lubang)],
      [`Bibit sulaman (${fmt(sulam)}%)`, fmtJumlah(r.sulaman)],
      [`Cadangan persemaian (${fmt(cad)}%)`, fmtJumlah(r.cadangan)],
      ['Total bibit', fmtJumlah(r.total)]
    ];
    if (r.galian) rows.push([`Volume galian per lubang (${fmt(lp)} × ${fmt(ll)} × ${fmt(ld)} cm)`, `${fmt(r.galian.perLubangM3, 3)} m³`], ['Volume galian seluruh lubang', `${fmt(r.galian.totalM3, 1)} m³`]);
    isi.push(judulHasil('Rincian'), tabel({ kepala: ['Uraian', 'Jumlah'], baris: rows, angka: [1] }));
    isi.push(para('Jumlah lubang dihitung dari luas ÷ ruang tumbuh per pohon. Di lapangan, jumlahnya bisa sedikit berbeda karena bentuk petak, batas, jalan inspeksi, dan sempadan sungai.', 'calc-mini'));
    if (j && j.halaman) isi.push(h('ul', { class: 'chips' }, h('li', {}, (() => { const a2 = tautan(j.halaman, `Panduan ${j.nama}`); a2.className = 'chip'; return a2; })())));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { p: j ? j.slug : null, pola: j && !kustom ? fPola.nilai() : null, tipe: kustom ? fTipe.nilai() : null, a: kustom ? fmtUrl(a) : null, b: kustom && fTipe.nilai() !== 'segitiga' ? fmtUrl(b) : null, luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(), sulam: fmtUrl(sulam), cad: cad ? fmtUrl(cad) : null, lp: lp ? fmtUrl(lp) : null, ll: ll ? fmtUrl(ll) : null, ld: ld ? fmtUrl(ld) : null });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Acuan', [SUMBER.permenlhk23]);
  hitung();
}
