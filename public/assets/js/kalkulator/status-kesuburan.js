// Kalkulator status kesuburan tanah (Pusat Penelitian Tanah 1995): kelas KTK, KB, P₂O₅ & K₂O HCl 25%, dan C-organik
// → status kesuburan, baris aturan yang dipakai, klaster bidang lahan (A/B/C), dan saran umum.
// Halaman: /kalkulator/status-kesuburan-tanah/ (id modul "status-kesuburan", lihat HALAMAN_KALKULATOR di preset.js).
import { h, kerangka, angka, grid, kelompok, pantau, statGrid, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, pesanGalat, langkahHitung, catatanSumber, tautan, ambilJSON } from './core.js?v=bd4a9823a3';
import { statusKesuburan, kelasParameter, cariKriteria, klasterDariStatus, LABEL_STATUS, LABEL_KLASTER } from '../kesuburan.js?v=bd4a9823a3';
import { fmt } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'status-kesuburan';
const URL_KRITERIA = '/data/kriteria-tanah.json';
const URL_ATURAN = '/data/status-kesuburan-ppt.json';

// Isian per parameter: id kriteria, parameter URL, kunci nilai bawaan, label, satuan, batas wajar.
const ISIAN = [
  { kriteria: 'ktk', q: 'ktk', b: 'ktk', label: 'KTK (kapasitas tukar kation)', pendek: 'KTK', satuan: 'cmol(+)/kg', max: 300 },
  { kriteria: 'kb', q: 'kb', b: 'kb', label: 'Kejenuhan basa (KB)', pendek: 'KB', satuan: '%', max: 150 },
  { kriteria: 'p2o5_hcl', q: 'p', b: 'p2o5', label: 'P₂O₅ potensial (HCl 25%)', pendek: 'P₂O₅ HCl 25%', satuan: 'mg/100 g', max: 2000 },
  { kriteria: 'k2o_hcl', q: 'k', b: 'k2o', label: 'K₂O potensial (HCl 25%)', pendek: 'K₂O HCl 25%', satuan: 'mg/100 g', max: 2000 },
  { kriteria: 'c_organik', q: 'c', b: 'c', label: 'C-organik', pendek: 'C-organik', satuan: '%', max: 60 }
];
/**
 * Nilai uji tanah ditampilkan seperti diisi (hingga 6 desimal), TIDAK dibulatkan: pembulatan bisa menyeberangi batas
 * kelas — KB 40,495 (Rendah, < 40,5) tampil "40,5", C-organik 0,9995 (Sangat rendah) tampil "1".
 */
const fmtNilai = (v) => fmt(v, 6);
const fmtPh = (v) => fmt(v, 6, 1);
const SINGKAT = { 'Sangat rendah': 'SR', Rendah: 'R', Sedang: 'S', Tinggi: 'T', 'Sangat tinggi': 'ST' };
const ARTI_KODE = { T: 'tinggi atau sangat tinggi', S: 'sedang', R: 'rendah atau sangat rendah', SR: 'KTK sangat rendah' };
const STATUS_KLASTER = { A: 'tinggi atau sangat tinggi', B: 'sedang', C: 'rendah atau sangat rendah' };
const NADA_STATUS = { 'sangat-tinggi': '', tinggi: '', sedang: 'gold', rendah: 'soil', 'sangat-rendah': 'bahaya' };
const PH_MASAM = ['Sangat masam', 'Masam'];
const NBSP = '\u00a0';
/**
 * Satuan di belakang angka: persen rapat ("65%"), satuan lain berspasi ("26 cmol(+)/kg"). Spasinya spasi tak terputus
 * agar "12 mg/100 g" tidak terpenggal menjadi "12 mg/100" + "g" di layar sempit.
 */
const denganSatuan = (teks, satuan) => (!satuan ? teks : satuan === '%' ? `${teks}%` : `${teks}${NBSP}${String(satuan).replace(/ /g, NBSP)}`);
/** Teks sel kelas: "Rendah → R" (panah dan kode tidak terpisah baris); bila tidak berkelas: belum diisi atau di luar kriteria. */
const teksKelasKode = (x) => (x.kelas ? `${x.kelasLabel}${NBSP}→${NBSP}${x.kelas}` : x.nilai === null ? 'belum diisi' : 'di luar kriteria');

async function ambilAman(url) {
  try { return await ambilJSON(url); } catch { return null; }
}

/** Petunjuk kelas dari kriteria: "Ekstrak HCl 25%. Kelas: SR < 15 · R 15–20 · …". */
function petunjukKelas(kriteria, id) {
  const p = cariKriteria(kriteria, id);
  if (!p || !Array.isArray(p.kelas)) return '';
  const kelas = p.kelas.map((x) => `${SINGKAT[x.label] || x.label} ${x.teks}`).join(' · ');
  return `${p.metode ? `${p.metode}. ` : ''}Kelas: ${kelas}.`;
}

/** Kelas kriteria-tanah.json berlabel tertentu ({ label, teks, min, max }) atau null. */
function kelasDari(kriteria, id, label) {
  const p = cariKriteria(kriteria, id);
  return p && Array.isArray(p.kelas) ? p.kelas.find((x) => x.label === label) || null : null;
}

function teksKelas(kriteria, id, label) {
  const k = kelasDari(kriteria, id, label);
  return k ? denganSatuan(k.teks, cariKriteria(kriteria, id).satuan) : '–';
}

/** Baris kedua kecil di dalam sel tabel (satuan, rentang kelas). */
const selBawah = (teks) => (teks ? h('span', { class: 'calc-sel-bawah', text: teks }) : null);
/** "rentang 1,00–2,00" dengan angka rentang tidak terpenggal (mis. "5–" + "16"). */
const selRentang = (k) => (k ? h('span', { class: 'calc-sel-bawah' }, 'rentang ', h('span', { class: 'calc-nowrap', text: k.teks })) : null);

const teksKode = (pola) => (pola === undefined || pola === null || pola === '*' ? 'semua' : Array.isArray(pola) ? pola.join(', ') : String(pola));

/** Tabel aturan lengkap; baris yang dipakai ditandai kelas + teks (bukan hanya warna). */
function tabelAturan(aturan, dipakai) {
  const baris = aturan.aturan.map((a) => {
    const cocok = dipakai && a.no === dipakai.no && (a.teks ?? '') === dipakai.teks;
    return h('tr', { class: cocok ? 'calc-cocok' : null },
      h('th', { scope: 'row', text: a.no === undefined ? '–' : String(a.no) }),
      h('td', { text: teksKode(a.ktk) }), h('td', { text: teksKode(a.kb) }), h('td', { text: a.teks || '' }),
      h('td', {}, LABEL_STATUS[a.status] || String(a.status || '–'), cocok ? h('strong', { class: 'calc-tanda', text: ' ← dipakai' }) : null));
  });
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table-compact' },
    h('caption', { text: aturan.judul || 'Kombinasi sifat kimia tanah dan status kesuburan tanah' }),
    h('thead', {}, h('tr', {}, ['No', 'KTK', 'KB', 'P₂O₅, K₂O, C-organik', 'Status'].map((t) => h('th', { scope: 'col', text: t })))),
    h('tbody', {}, baris)));
}

function daftarKlaster(klaster) {
  return h('ul', { class: 'calc-klaster-daftar' }, ['A', 'B', 'C'].map((kl) => h('li', { class: kl === klaster ? 'aktif' : null },
    h('span', { class: `calc-klaster k-${kl.toLowerCase()}`, 'aria-hidden': 'true', text: kl }),
    h('span', {}, h('strong', { text: LABEL_KLASTER[kl] }), ` — status ${STATUS_KLASTER[kl]}.`, kl === klaster ? h('strong', { class: 'calc-tanda', text: ' Bidang lahan ini.' }) : null))));
}

/** Saran umum yang aman berdasarkan kelas; setiap butir boleh berisi tautan. */
function saranUmum(r, phLabel) {
  const rendah = (id) => r.kelas[id] === 'R' || r.kelas[id] === 'SR';
  const butir = (teks, ...tautanList) => h('li', {}, teks, ...tautanList.flatMap((t, i) => [i ? ', ' : ' Baca: ', tautan(t[0], t[1])]), tautanList.length ? '.' : null);
  const out = [];
  const phMasam = PH_MASAM.includes(phLabel);
  if (rendah('kb') && (phLabel === null || phMasam)) {
    out.push(butir(`Kejenuhan basa rendah${phMasam ? ' dan pH masam' : ''}: kation basa (Ca, Mg, K) sedikit. Pertimbangkan pengapuran; takarannya dihitung dari hasil uji Al dapat ditukar (Al-dd), bukan ditebak.`, ['/kalkulator/kebutuhan-kapur/', 'kalkulator kebutuhan kapur'], ['/tanah/ph-tanah-dan-pengapuran/', 'pH tanah dan pengapuran']));
  } else if (rendah('kb')) {
    out.push(butir('Kejenuhan basa rendah walaupun pH tidak masam: periksa Ca, Mg, dan K dapat ditukar pada lembar hasil lab dan tanyakan laboratorium sebelum mengapur.', ['/tanah/membaca-hasil-uji-tanah/', 'membaca hasil uji tanah']));
  } else if (phMasam) {
    out.push(butir('pH masam: periksa Al dapat ditukar (Al-dd). Bila tinggi, pertimbangkan pengapuran sesuai hasil uji itu.', ['/kalkulator/kebutuhan-kapur/', 'kalkulator kebutuhan kapur']));
  }
  if (rendah('c_organik')) out.push(butir('C-organik rendah: tambahkan bahan organik — kompos, pupuk kandang matang, atau kembalikan jerami dan sisa tanaman — untuk memperbaiki daya simpan hara dan air.', ['/tanah/bahan-organik-tanah/', 'bahan organik tanah'], ['/pupuk/kompos/', 'kompos']));
  if (rendah('ktk')) out.push(butir('KTK rendah: tanah hanya mampu menahan sedikit hara sehingga pupuk mudah tercuci. Berikan pupuk secara bertahap (dibagi beberapa kali) dan tambahkan bahan organik.'));
  if (rendah('p2o5')) out.push(butir('Cadangan fosfat (P₂O₅ HCl 25%) rendah: berikan pupuk P, misalnya SP-36, sesuai rekomendasi uji tanah atau anjuran setempat.', ['/hara/fosfor/', 'fosfor'], ['/kalkulator/dosis-pupuk/', 'kalkulator dosis pupuk']));
  if (rendah('k2o')) out.push(butir('Cadangan kalium (K₂O HCl 25%) rendah: berikan pupuk K, misalnya KCl, dan kembalikan jerami atau sisa tanaman ke lahan.', ['/hara/kalium/', 'kalium']));
  if (!out.length) out.push(butir('Tidak ada parameter berkelas rendah. Pertahankan dengan pemupukan berimbang sesuai kebutuhan tanaman dan pengembalian bahan organik.'));
  return out;
}

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator status kesuburan tanah', ringkas: 'Status kesuburan bidang lahan dari lima hasil uji tanah menurut Pusat Penelitian Tanah (1995), beserta klaster A/B/C.', ikon: 'tanah' });
  const [kriteria, aturanData] = await Promise.all([ambilAman(URL_KRITERIA), ambilAman(URL_ATURAN)]);
  const adaKriteria = !!kriteria && ISIAN.every((x) => cariKriteria(kriteria, x.kriteria));
  const aturan = aturanData && Array.isArray(aturanData.aturan) && aturanData.aturan.length ? aturanData : null;

  // Tautan bagikan memuat semua isian yang terisi; isian yang tidak ada di tautan itu memang kosong (bukan nilai bawaan).
  const dariTautan = [...ISIAN.map((x) => x.q), 'ph'].some((q) => params.has(q));
  const awal = (q, b) => (dariTautan ? P(q) ?? '' : b);
  const f = {};
  for (const x of ISIAN) {
    f[x.q] = angka({ label: x.label, nilai: awal(x.q, B[x.b]), satuan: x.satuan, min: 0, max: x.max, wajib: false, placeholder: 'hasil lab', hint: petunjukKelas(kriteria, x.kriteria) });
  }
  const fPh = angka({ label: 'pH H₂O (opsional)', nilai: awal('ph', B.ph), min: 0, max: 14, wajib: false, hint: 'Tidak ikut menentukan status; dipakai untuk saran pengapuran.' });
  k.form.append(kelompok('Hasil uji tanah dari laboratorium', grid(...ISIAN.map((x) => f[x.q].el), fPh.el)));

  let url = '';
  function hitung() {
    if (!adaKriteria) {
      k.hasil.replaceChildren(callout('danger', 'Kriteria uji tanah belum termuat', `Batas kelas tiap parameter (${URL_KRITERIA}) gagal dimuat, sehingga status kesuburan belum bisa dihitung. Muat ulang halaman atau coba lagi nanti.`));
      return;
    }
    let ok = true;
    const nilai = {};
    for (const x of ISIAN) { const r = f[x.q].baca(); if (!r.ok) ok = false; nilai[x.kriteria] = r.nilai; }
    const rPh = fPh.baca();
    if (!rPh.ok) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const ph = rPh.nilai;
    const phLabel = ph === null ? null : kelasParameter(kriteria, 'ph_h2o', ph);
    const r = statusKesuburan(nilai, kriteria, aturan);
    url = tulisUrl(ID, { ktk: fmtUrl(nilai.ktk), kb: fmtUrl(nilai.kb), p: fmtUrl(nilai.p2o5_hcl), k: fmtUrl(nilai.k2o_hcl), c: fmtUrl(nilai.c_organik), ph: fmtUrl(ph) });

    const terisi = ISIAN.filter((x) => nilai[x.kriteria] !== null);
    if (!terisi.length) {
      k.hasil.replaceChildren(para('Isi kelima hasil uji tanah di atas untuk melihat status kesuburan bidang lahan Anda.'));
      return;
    }
    const isi = [ringkasMasukan([...terisi.map((x) => `${x.pendek} ${denganSatuan(fmtNilai(nilai[x.kriteria]), x.satuan)}`), ph !== null ? `pH ${fmtPh(ph)}` : null])];
    const klaster = klasterDariStatus(r.status);
    if (r.status) {
      isi.push(statGrid([
        { nilai: LABEL_STATUS[r.status], label: 'status kesuburan tanah (PPT 1995)', nada: NADA_STATUS[r.status] },
        { nilai: `Klaster ${klaster}`, label: `${LABEL_KLASTER[klaster].replace(/^Klaster [ABC] — /, '')} — klaster bidang lahan`, nada: NADA_STATUS[r.status] },
        { nilai: r.aturan.no !== null ? `Aturan ${r.aturan.no}` : 'Aturan', label: `KTK ${r.kelas.ktk}, KB ${r.kelas.kb}: ${r.aturan.teks}. P₂O₅, K₂O, C-organik = ${r.jumlah.T} T, ${r.jumlah.S} S, ${r.jumlah.R} R`, nada: 'info' }
      ]));
    } else if (r.alasan === 'kurang') {
      // "kurang" juga mencakup angka yang terisi tetapi tidak masuk kelas mana pun — jangan disebut "belum diisi".
      const nama = (kosong) => r.rincian.filter((x) => r.kurang.includes(x.id) && (x.nilai === null) === kosong).map((x) => x.label).join(', ');
      const belum = nama(true);
      const luar = nama(false);
      isi.push(callout('warn', 'Lengkapi hasil uji tanah', [
        'Status kesuburan memerlukan kelima parameter.',
        belum ? `Belum diisi: ${belum}.` : '',
        luar ? `Tidak masuk kelas mana pun pada kriteria uji tanah: ${luar}.` : '',
        'Kelas parameter yang sudah diisi tampil di bawah.'
      ].filter(Boolean).join(' ')));
    } else if (r.alasan === 'tanpa-aturan') {
      isi.push(callout('warn', 'Tabel aturan belum tersedia', `Tabel kombinasi PPT 1995 (${URL_ATURAN}) belum tersedia atau gagal dimuat, jadi status kesuburan dan klaster belum bisa ditentukan. Kelas tiap parameter di bawah tetap dapat dipakai. Coba lagi nanti.`));
    } else if (r.alasan === 'status-tidak-dikenal') {
      isi.push(callout('danger', 'Tabel aturan tidak sah', `Baris aturan ${r.aturan && r.aturan.no !== null ? r.aturan.no : ''} untuk KTK ${r.kelas.ktk}, KB ${r.kelas.kb} memakai status yang tidak dikenal, jadi status kesuburan tidak ditampilkan. Mohon laporkan kepada pengelola situs.`));
    } else {
      isi.push(callout('danger', 'Kombinasi tidak tercakup aturan', `Tidak ada baris tabel aturan yang dapat dipakai untuk KTK ${r.kelas.ktk}, KB ${r.kelas.kb} dengan ${r.jumlah.T} T, ${r.jumlah.S} S, ${r.jumlah.R} R. Mohon laporkan kepada pengelola situs.`));
    }

    // Kelas tiap parameter (+ pH sebagai keterangan). Tiga kolom agar muat di layar 320 px tanpa menggulir tabel:
    // satuan di bawah nama parameter, kelas + kode ("Rendah → R", seperti contoh di halaman) dengan rentangnya di bawah.
    const baris = r.rincian.map((x) => {
      const isian = ISIAN.find((y) => y.kriteria === x.kriteria);
      const kelasIni = x.kelasLabel ? kelasDari(kriteria, x.kriteria, x.kelasLabel) : null;
      return h('tr', {},
        h('th', { scope: 'row' }, isian ? isian.pendek : x.label, selBawah(isian ? isian.satuan : '')),
        h('td', { class: 'num', text: x.nilai === null ? '–' : fmtNilai(x.nilai) }),
        h('td', {}, teksKelasKode(x), selRentang(kelasIni)));
    });
    if (ph !== null) {
      const kelasPh = phLabel ? kelasDari(kriteria, 'ph_h2o', phLabel) : null;
      baris.push(h('tr', {}, h('th', { scope: 'row' }, 'pH H₂O', selBawah('keterangan, tidak dinilai')), h('td', { class: 'num', text: fmtPh(ph) }),
        h('td', {}, phLabel || 'di luar kriteria', selRentang(kelasPh))));
    }
    isi.push(judulHasil('Kelas tiap parameter'), h('div', { class: 'table-wrap' }, h('table', { class: 'table-compact calc-kelas' },
      h('thead', {}, h('tr', {}, ['Parameter', 'Nilai', 'Kelas'].map((t, i) => h('th', { scope: 'col', class: i === 1 ? 'num' : null, text: t })))),
      h('tbody', {}, baris))));
    isi.push(para(`Kode: ${Object.entries(ARTI_KODE).map(([kd, arti]) => `${kd} = ${arti}`).join('; ')}. pH tidak dipakai dalam tabel PPT.`, 'calc-mini'));

    if (r.status) {
      isi.push(judulHasil('Arti klaster bidang lahan'), daftarKlaster(klaster),
        para('Klaster bidang lahan dipakai aplikasi pendataan petani bila kelima hasil uji tanah lengkap. Kelas kesuburan provinsi di peta potensi hanya indikatif; untuk satu bidang lahan, uji tanah lebih tepat.', 'calc-mini'));
    }
    if (!r.kurang.length) {
      isi.push(callout('tip', 'Saran umum', h('ul', {}, saranUmum(r, phLabel)), 'Saran ini bersifat umum. Takaran pupuk dan kapur untuk lahan Anda tetap mengikuti rekomendasi uji tanah dan penyuluh setempat.'));
    }
    if (aturan) {
      isi.push(h('details', { class: 'calc-aturan' }, h('summary', { text: `Tabel aturan PPT 1995 (${aturan.aturan.length} baris)` }), tabelAturan(aturan, r.aturan),
        para('Aturan dibaca dari atas ke bawah dalam kelompok KTK dan KB yang sama; baris pertama yang syaratnya cocok menentukan status.', 'calc-mini')));
    }
    const langkah = r.rincian.filter((x) => x.kelas).map((x) => {
      const isian = ISIAN.find((y) => y.kriteria === x.kriteria);
      return `${isian ? isian.pendek : x.label} ${fmtNilai(x.nilai)} → ${x.kelasLabel} (${teksKelas(kriteria, x.kriteria, x.kelasLabel)}) → ${x.kelas}`;
    });
    if (r.jumlah) langkah.push(`P₂O₅, K₂O, C-organik: ${r.jumlah.T} T, ${r.jumlah.S} S, ${r.jumlah.R} R`);
    if (r.status) langkah.push(`Kelompok KTK ${r.kelas.ktk}, KB ${r.kelas.kb} → baris ${r.aturan.no ?? ''} "${r.aturan.teks}" → status ${LABEL_STATUS[r.status]}`, `Status ${LABEL_STATUS[r.status]} → ${LABEL_KLASTER[klaster]}`);
    if (langkah.length) isi.push(langkahHitung(langkah));
    isi.push(h('ul', { class: 'chips' }, [
      ['/tanah/uji-tanah/', 'Cara uji tanah'], ['/tanah/membaca-hasil-uji-tanah/', 'Membaca hasil uji tanah'],
      ['/peta-potensi/kesuburan-tanah/', 'Peta kesuburan tanah'], ['/kalkulator/kebutuhan-kapur/', 'Kebutuhan kapur'], ['/kalkulator/dosis-pupuk/', 'Dosis pupuk']
    ].map(([href, teks]) => h('li', {}, h('a', { class: 'chip', href, text: teks })))));
    k.hasil.replaceChildren(...isi);
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber', [SUMBER.ppt1995, SUMBER.kriteriaTanah, aturan ? `tabel aturan: ${URL_ATURAN}` : null]);
  hitung();
}
