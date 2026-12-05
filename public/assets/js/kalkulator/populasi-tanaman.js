// Kalkulator populasi tanaman: titik tanam per m², per ha, per luas + pratinjau denah SVG.
import { h, s, kerangka, angka, bidangRentang, bidangTeks, pilih, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { polaDariIsian, hitungPopulasi, parseDaftarAngka, TIPE_POLA, kaliR } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtRentangJumlah, fmtJumlah } from '../agro.js?v=bd4a9823a3';
import { BAWAAN } from './preset.js?v=bd4a9823a3';

const ID = 'populasi-tanaman';

/** Denah kecil: titik tanam dalam jendela beberapa baris. Satuan masukan cm. */
export function denah(pola, satuan = 'cm') {
  const ukur = (cm) => (satuan === 'm' ? `${fmt(cm / 100)} m` : `${fmt(cm)} cm`);
  const tipe = pola.tipe || 'persegi';
  const a = pola.jarak_cm[0];
  const b = pola.jarak_cm.length > 1 ? pola.jarak_cm[1] : a;
  const pts = [];
  const lorong = [];
  const label = [];
  let w;
  let tinggi;
  if (tipe === 'segitiga') {
    const dy = a * Math.sqrt(3) / 2;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) pts.push([c * a + (r % 2 ? a / 2 : 0), r * dy]);
    w = 4.5 * a; tinggi = 4 * dy;
    label.push({ x1: 0, y1: -0.35 * a, x2: a, y2: -0.35 * a, t: `s = ${ukur(a)}` });
  } else if (tipe === 'legowo' || tipe === 'baris-ganda') {
    const k = pola.baris_per_unit || 2;
    const L = pola.lorong_cm;
    const db = Array.isArray(pola.dalam_baris_cm) && pola.dalam_baris_cm.length === k ? pola.dalam_baris_cm : Array.from({ length: k }, () => b);
    const lebarUnit = (k - 1) * a + L;
    const maxB = Math.max(...db);
    tinggi = 4 * maxB;
    for (let u = 0; u < 2; u++) {
      const x0 = u * lebarUnit;
      for (let r = 0; r < k; r++) {
        const n = Math.floor(tinggi / db[r] + 1e-9);
        for (let i = 0; i <= n; i++) pts.push([x0 + r * a, i * db[r]]);
      }
      if (u === 0) lorong.push([x0 + (k - 1) * a, L]);
    }
    w = 2 * lebarUnit - L;
    if (k > 1) label.push({ x1: 0, y1: -0.12 * tinggi, x2: a, y2: -0.12 * tinggi, t: `a = ${ukur(a)}` });
    label.push({ x1: (k - 1) * a, y1: -0.12 * tinggi, x2: (k - 1) * a + L, y2: -0.12 * tinggi, t: `lorong ${ukur(L)}` });
  } else {
    for (let c = 0; c < 5; c++) for (let r = 0; r < 5; r++) pts.push([c * a, r * b]);
    w = 4 * a; tinggi = 4 * b;
    label.push({ x1: 0, y1: -0.3 * b, x2: a, y2: -0.3 * b, t: `a = ${ukur(a)}` });
  }
  const W = 320;
  const pad = 28;
  const padKanan = tipe === 'persegi' || !['segitiga', 'legowo', 'baris-ganda'].includes(tipe) ? 76 : pad;
  let skala = (W - pad - padKanan) / Math.max(w, 1);
  let H = tinggi * skala + 2 * pad + 10;
  if (H > 300) { skala *= (300 - 2 * pad - 10) / (tinggi * skala); H = 300; }
  const X = (x) => pad + x * skala;
  const Y = (y) => pad + 10 + y * skala;
  const r = Math.max(2.2, Math.min(6, Math.min(a, b) * skala * 0.18));
  const svg = s('svg', { viewBox: `0 0 ${W} ${Math.round(H)}`, role: 'img', 'aria-label': 'Pratinjau denah titik tanam' }, s('title', {}, 'Pratinjau denah titik tanam'));
  for (const [x0, L] of lorong) svg.append(s('rect', { class: 'denah-lorong', x: X(x0) + r + 1, y: Y(0) - r - 2, width: Math.max(1, L * skala - 2 * r - 2), height: tinggi * skala + 2 * r + 4, rx: 4 }));
  for (const lb of label) {
    svg.append(s('line', { class: 'denah-garis', x1: X(lb.x1), y1: Y(lb.y1), x2: X(lb.x2), y2: Y(lb.y2), 'stroke-width': 1 }));
    svg.append(s('text', { class: 'denah-teks', x: (X(lb.x1) + X(lb.x2)) / 2, y: Y(lb.y1) - 5, 'text-anchor': 'middle' }, lb.t));
  }
  if (tipe !== 'segitiga' && tipe !== 'legowo' && tipe !== 'baris-ganda') {
    svg.append(s('line', { class: 'denah-garis', x1: X(4 * a) + 12, y1: Y(0), x2: X(4 * a) + 12, y2: Y(b), 'stroke-width': 1 }));
    svg.append(s('text', { class: 'denah-teks', x: X(4 * a) + 16, y: (Y(0) + Y(b)) / 2 + 4 }, `b = ${ukur(b)}`));
  }
  for (const [x, y] of pts) svg.append(s('circle', { class: 'denah-titik', cx: X(x).toFixed(1), cy: Y(y).toFixed(1), r: r.toFixed(1) }));
  return svg;
}

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator populasi tanaman', ringkas: 'Jumlah titik tanam per m², per hektare, dan untuk luas lahan Anda dari pola dan jarak tanam.', ikon: 'luas' });
  const satuanData = await muatSatuan();

  const fTipe = pilih({ label: 'Pola tanam', opsi: TIPE_POLA.map((t) => ({ value: t.id, label: t.nama })), nilai: TIPE_POLA.some((t) => t.id === P('tipe')) ? P('tipe') : B.tipe });
  const fSatJ = pilih({ label: 'Satuan jarak', opsi: [{ value: 'cm', label: 'cm' }, { value: 'm', label: 'meter' }], nilai: P('js') === 'm' ? 'm' : B.satuanJarak });
  const fA = angka({ label: 'Jarak antarbaris (a)', nilai: P('a') ?? B.a, lebihDari: 0 });
  const fB = angka({ label: 'Jarak dalam baris (b)', nilai: P('b') ?? B.b, lebihDari: 0 });
  const fL = angka({ label: 'Lebar lorong (L)', nilai: P('l') ?? B.lorong, lebihDari: 0, hint: 'Jarak kosong di antara unit baris.' });
  const fK = angka({ label: 'Baris per unit (k)', nilai: P('kb') ?? B.k, min: 1, max: 12, bulat: true, hint: 'Legowo 2:1 = 2; legowo 4:1 = 4.' });
  const fDB = bidangTeks({ label: 'Jarak dalam baris tiap baris (opsional)', nilai: P('db') ?? '', placeholder: 'mis. 12,5; 25; 25; 12,5', hint: 'Bila tiap baris berbeda; pisahkan dengan titik koma. Kosongkan bila semua sama dengan b.', lebar: true });
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  const fIsi = bidangRentang({ label: 'Bibit per lubang (opsional)', nilai: P('isi') ?? '', wajib: false, min: 0.01, max: 100, hint: 'Isi untuk menghitung jumlah bibit, mis. 2–3.' });
  k.form.append(kelompok('Pola & jarak tanam', grid(fTipe.el, fSatJ.el, fA.el, fB.el, fL.el, fK.el, fDB.el)), kelompok('Lahan', grid(fLuas.el, fIsi.el)));

  let url = '';
  function hitung() {
    const tipe = fTipe.nilai();
    const legowo = tipe === 'legowo' || tipe === 'baris-ganda';
    fB.el.hidden = tipe === 'segitiga';
    fL.el.hidden = !legowo; fK.el.hidden = !legowo; fDB.el.hidden = !legowo;
    fA.el.querySelector('label').textContent = tipe === 'segitiga' ? 'Jarak antartanaman (s)' : legowo ? 'Jarak antarbaris dalam unit (a)' : 'Jarak antarbaris (a)';
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const a = baca(fA);
    const b = tipe === 'segitiga' ? a : baca(fB);
    const L = legowo ? baca(fL) : null;
    const kb = legowo ? baca(fK) : null;
    let dalam = null;
    if (legowo) {
      dalam = parseDaftarAngka(fDB.nilai());
      if (Number.isNaN(dalam) || (Array.isArray(dalam) && kb && dalam.length !== kb)) { fDB.galat(`Isi ${kb || 'k'} angka (satu per baris), atau kosongkan.`); ok = false; } else fDB.galat('');
    }
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    const isi = baca(fIsi);
    if (!ok) { pesanGalat(k.hasil); return; }
    const satJ = fSatJ.nilai();
    const pola = polaDariIsian({ tipe, satuan: satJ, a, b, lorong: L, k: kb, dalamBaris: dalam });
    const r = hitungPopulasi({ pola, luasM2 });
    if (!r) { pesanGalat(k.hasil, 'Pola tidak bisa dihitung. Periksa jarak tanam.'); return; }
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const u = satJ === 'm' ? 'm' : 'cm';
    const jarakTeks = tipe === 'segitiga' ? `segitiga s = ${fmt(a)} ${u}` : legowo ? `${TIPE_POLA.find((t) => t.id === tipe).nama.toLowerCase()} ${kb}:1, a = ${fmt(a)} ${u}, b = ${dalam ? dalam.map((x) => fmt(x)).join('; ') : fmt(b)} ${u}, lorong ${fmt(L)} ${u}` : `persegi ${fmt(a)} × ${fmt(b)} ${u}`;
    const luasTitik = r.luasPerTitikM2;
    const isiHasil = [
      ringkasMasukan([jarakTeks, `luas ${luasTeks}${luasM2Teks}`]),
      statGrid([
        { nilai: fmt(r.perM2, r.perM2 < 1 ? 4 : 2), satuan: 'titik/m²', label: 'titik tanam per meter persegi' },
        { nilai: fmt(r.perHa, 0), satuan: 'titik/ha', label: 'per hektare (10.000 m²)', nada: 'gold' },
        { nilai: fmtJumlah(r.perLuas), satuan: 'titik', label: `untuk ${luasTeks}`, nada: 'soil' },
        { nilai: luasTitik < 1 ? fmt(luasTitik * 10000, 0) : fmt(luasTitik, 2), satuan: luasTitik < 1 ? 'cm²' : 'm²', label: `ruang tumbuh per titik${luasTitik < 1 ? ` (${fmt(luasTitik, 4)} m²)` : ''}`, nada: 'info' }
      ])
    ];
    if (isi) {
      isiHasil.push(judulHasil('Kebutuhan bibit'), tabel({ kepala: ['Uraian', 'Per m²', 'Per hektare', `Per ${luasTeks}`], baris: [[`Bibit (${fmtRentangJumlah(isi)} per titik)`, fmtRentangJumlah(kaliR(isi, r.perM2)), fmtRentangJumlah(kaliR(isi, r.perHa)), fmtRentangJumlah(kaliR(isi, r.perLuas))]], angka: [1, 2, 3] }));
    }
    const cm = { ...pola };
    isiHasil.push(judulHasil('Pratinjau denah'), h('figure', { class: 'calc-denah' }, denah(cm, satJ), h('figcaption', { text: tipe === 'segitiga' ? 'Baris berselang digeser setengah jarak; jarak antarbaris = 0,866 × s.' : legowo ? 'Kotak berwarna = lorong kosong. Dua unit baris ditampilkan.' : 'Titik tanam pada pola persegi (tegel).' })));
    if (legowo) isiHasil.push(para('Rumus legowo: titik per m² = Σ(100 ÷ bᵢ) × 100 ÷ ((k − 1) × a + L), dengan a, b, L dalam cm.', 'calc-mini'));
    k.hasil.replaceChildren(...isiHasil);
    url = tulisUrl(ID, { tipe, js: satJ, a: fmtUrl(a), b: tipe === 'segitiga' ? null : fmtUrl(b), l: legowo ? fmtUrl(L) : null, kb: legowo ? fmtUrl(kb) : null, db: legowo && fDB.nilai() ? fDB.nilai() : null, luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(), isi: isi ? fmtUrl(isi) : null });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  hitung();
}
