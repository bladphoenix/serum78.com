// Kalkulator jadwal tanam: agenda pemupukan, pemeliharaan, dan perkiraan panen dari tanggal tanam/semai.
import { h, kerangka, pilih, bidangTanggal, grid, pantau, statGrid, tabel, judulHasil, para, daftar, callout, ringkasMasukan, pasangAksi, tulisUrl, pesanGalat, tombol, unduhBerkas, tautan, muatKomoditas, hariIniIso } from './core.js?v=bd4a9823a3';
import { jadwalTanam, buatIcs, kelompokKomoditas, fmtTanggal, fmtRentangTanggal, isoValid, selisihHari } from './rumus.js?v=bd4a9823a3';
import { BAWAAN } from './preset.js?v=bd4a9823a3';

const ID = 'jadwal-tanam';
const JENIS = { semai: 'Semai', tanam: 'Tanam', pupuk: 'Pupuk', pemeliharaan: 'Pemeliharaan', panen: 'Panen' };

export async function mount(el, { preset, params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator jadwal tanam', ringkas: 'Agenda pemupukan dan perkiraan panen dari tanggal tanam, bisa diunduh ke kalender ponsel (.ics).', ikon: 'kalender' });
  const komoditas = await muatKomoditas();
  const bySlug = Object.fromEntries(komoditas.map((x) => [x.slug, x]));
  const grup = kelompokKomoditas(komoditas, (x) => (x.pupuk && Array.isArray(x.pupuk.jadwal) && x.pupuk.jadwal.length) || x.umur_panen);
  if (!grup.length) {
    k.hasil.replaceChildren(callout('warn', 'Data belum tersedia', 'Data jadwal komoditas belum dapat dimuat. Coba muat ulang halaman nanti.'));
    return;
  }
  let slug0 = P('k') || preset || B.k;
  let catatanAwal = '';
  const tersedia = (x) => grup.some((g) => g.items.some((i) => i.slug === x));
  if (!tersedia(slug0)) {
    if (P('k') || preset) catatanAwal = `Jadwal untuk “${slug0}” belum tersedia di data. Ditampilkan komoditas lain.`;
    slug0 = tersedia(B.k) ? B.k : grup[0].items[0].slug;
  }
  const fKom = pilih({ label: 'Komoditas', opsi: grup.map((g) => ({ grup: g.label, opsi: g.items.map((x) => ({ value: x.slug, label: x.nama })) })), nilai: slug0 });
  const fTanam = bidangTanggal({ label: 'Tanggal tanam', nilai: isoValid(P('tanam')) ? P('tanam') : hariIniIso(), hint: 'Hari bibit dipindah ke lahan atau benih ditanam (0 HST).' });
  const fSemai = bidangTanggal({ label: 'Tanggal semai (opsional)', nilai: isoValid(P('semai')) ? P('semai') : '', hint: 'Untuk tanaman yang disemai dulu, mis. padi pindah tanam (0 HSS).' });
  k.form.append(grid(fKom.el, fTanam.el, fSemai.el));

  let url = '';
  let terakhir = null;
  function hitung() {
    const kom = bySlug[fKom.nilai()];
    const adaPersemaian = !!(kom && kom.benih && kom.benih.persemaian);
    fSemai.el.hidden = !adaPersemaian && !fSemai.nilai();
    const tanam = fTanam.nilai();
    if (!isoValid(tanam)) { fTanam.galat('Pilih tanggal tanam.'); pesanGalat(k.hasil); return; }
    fTanam.galat('');
    const semai = fSemai.el.hidden ? '' : fSemai.nilai();
    const r = jadwalTanam({ komoditas: kom, tanam, semai: isoValid(semai) ? semai : null });
    if (!r) { pesanGalat(k.hasil); return; }
    terakhir = { r, kom };
    const panen = r.kegiatan.find((e) => e.jenis === 'panen');
    const isi = [ringkasMasukan([kom.nama, `tanam ${fmtTanggal(tanam)}`, isoValid(semai) ? `semai ${fmtTanggal(semai)}` : null])];
    if (catatanAwal) isi.push(callout('warn', null, catatanAwal));
    isi.push(statGrid([
      { nilai: fmtTanggal(tanam), satuan: '', label: 'tanggal tanam (0 HST)' },
      panen ? { nilai: fmtRentangTanggal(panen.dari, panen.sampai), satuan: '', label: `perkiraan panen (${panen.umur})`, nada: 'soil' } : null,
      panen ? { nilai: `${selisihHari(tanam, panen.dari)}–${selisihHari(tanam, panen.sampai)}`, satuan: 'hari', label: 'dari tanam sampai panen', nada: 'gold' } : null
    ]));
    const baris = r.kegiatan.map((e) => [
      e.dari ? fmtRentangTanggal(e.dari, e.sampai) : e.sebelum ? `Sebelum ${fmtTanggal(e.sebelumTanggal || tanam)}` : e.butuhSemai ? 'Isi tanggal semai' : 'Lihat keterangan',
      e.umur || '–',
      e.kegiatan || JENIS[e.jenis] || '–',
      e.rincian || '–'
    ]);
    isi.push(judulHasil('Agenda kegiatan'), tabel({ kepala: ['Tanggal', 'Umur/waktu', 'Kegiatan', 'Rincian'], baris }));
    if (!(kom.pupuk && kom.pupuk.jadwal && kom.pupuk.jadwal.length)) isi.push(callout('note', 'Jadwal pemupukan belum ada', 'Data komoditas ini belum memuat jadwal pemupukan bertahap; yang ditampilkan baru perkiraan panen.'));
    if (r.catatan.length) isi.push(daftar(r.catatan, 'calc-mini'));
    const link = [];
    if (kom.halaman) link.push(tautan(kom.halaman, `Panduan ${kom.nama.toLowerCase()}`));
    link.push(tautan(`/kalkulator/kebutuhan-tanam/?k=${encodeURIComponent(kom.slug)}`, 'Kebutuhan bibit & pupuk'));
    isi.push(h('ul', { class: 'chips' }, link.map((a) => { a.className = 'chip'; return h('li', {}, a); })));
    isi.push(para('Tanggal adalah perkiraan dari umur tanaman. Umur panen nyata bergantung pada varietas, ketinggian tempat, dan cuaca; amati ciri panen di lapangan.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { k: kom.slug, tanam, semai: isoValid(semai) ? semai : null });
  }

  const ics = tombol('Unduh ke kalender (.ics)', {
    nama: 'kalender',
    onClick: () => {
      if (!terakhir) return;
      const isi = buatIcs(terakhir.r.kegiatan, { judul: `Jadwal ${terakhir.kom.nama} — Serum78` });
      unduhBerkas(`jadwal-${terakhir.kom.slug}-${fTanam.nilai()}.ics`, isi, 'text/calendar;charset=utf-8');
    }
  });
  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url, ekstra: [ics] });
  hitung();
}
